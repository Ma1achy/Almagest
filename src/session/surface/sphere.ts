import { convert } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { turnedFrame, type Sphere } from '../../engine/simulate/worlds/scene';
import type { Moment } from '../../universe/time/clock';
import type { DesignSky } from '../../makers/shared/light/sources/design';
import { lightAtBody } from '../../engine/render/matter/surface/answers';
import { designNamed, type Design } from '../worlds/design';
import { placeKey, placeParts, type PlaceParts } from '../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { systemWithAge } from '../../universe/systems/dated';
import { surfaceOf } from '../star-systems/surface';
import { landAtDate } from '../star-systems/terrain';

export function starsOver({ scene }: Design, sphere: Sphere, time: Moment) {
  const own = turnedFrame({ ...scene, time }, sphere);
  return scene.spheres.filter(sun => sun.temperatureK > 0 && sun.albedo === undefined)
    .map(sun => ({ id: sun.id, radiusM: sun.radiusM, positionM: convert({ frame: scene.frame, cell: [0, 0, 0], offset: sun.position }, own).offset, temperatureK: sun.temperatureK }));
}

export async function pictureSphere(take: Take, asked: PlaceAsked, parts: PlaceParts): Promise<Answer<{ sphere: Pick<Sphere, 'land' | 'radiusM' | 'air'>; design?: DesignSky }>> {
  const { address } = asked;
  const design = designNamed(parts.galaxy);
  if (design) {
    const { scene } = design;
    const sphere = scene.spheres.find(body => body.id === parts.body);
    const key = sphere && placeKey({ galaxy: parts.galaxy, star: scene.of, body: sphere.id, ground: parts.ground });
    if (!sphere?.land || !sphere.groundDesign || key !== address)
      return failed({ kind: 'nothing-there', address, what: 'ground of the design' });
    const air = sphere.air;
    const { gases, wetSurface } = sphere.groundDesign;
    if (air && !gases) return failed({ kind: 'part-not-in-yet', what: 'gas mixture for ' + design.name });
    return succeeded({ sphere, design: { radiusM: sphere.radiusM, stars: starsOver(design, sphere, asked.moment), air: air && gases && {
      kind: 'air-windows', address, areaM2: 1, observerAltitudeM: 0, surfacePressurePa: air.pressurePa, gravityMS2: sphere.land.gravity,
      temperatureK: air.temperatureK, gases, dustDepthV: air.dust.depth, wetSurface,
    } } });
  }
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const dated = await ages.value.of(asked);
  if (!dated.ok) return dated;
  const { system, body } = dated.value;
  if (!body || !system || body.kind === 'star') return failed({ kind: 'nothing-there', address, what: 'solid ground at this date' });
  const sphere = surfaceOf(systemWithAge(system.system, system.ageGyr), body);
  return succeeded({ sphere: sphere.land ? { ...sphere, land: landAtDate(sphere.land, asked.moment) } : sphere });
}

export async function lightHere(take: Take, asked: PlaceAsked): ReturnType<typeof lightAtBody> {
  const face = await take('light');
  if (!face.ok) return face;
  const parts = placeParts(asked.address);
  const design = parts.ok && designNamed(parts.value.galaxy);
  if (!parts.ok || !design) return lightAtBody(face.value, asked);
  const unlanded = design.scene.spheres.find(({ id, land, air, planet }) => id === parts.value.body && (planet?.giant || !land && !air));
  if (unlanded) return lightAtBody(face.value, asked, { radiusM: unlanded.radiusM, stars: starsOver(design, unlanded, asked.moment) });
  const lit = await pictureSphere(take, asked, parts.value);
  return lit.ok ? lightAtBody(face.value, asked, lit.value.design) : lit;
}
