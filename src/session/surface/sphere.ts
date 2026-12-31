import { len, type Vector3 } from '../../core/math/vec';
import type { Bands } from '../../core/physics/light/emission/bands';
import { linearRgb, rgbInBands } from '../../core/physics/light/colour/crossing';
import { convert } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { turnedFrame, type Sphere } from '../../engine/simulate/worlds/scene';
import type { Moment } from '../../universe/time/clock';
import type { Air } from '../../makers/land/planet-sites/air';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import { studioLight } from '../../makers/built/made/bright';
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
    .map(sun => ({ id: sun.id, radiusM: sun.radiusM, positionM: convert({ frame: scene.frame, cell: [0, 0, 0], offset: sun.position }, own).offset, temperatureK: sun.temperatureK, sends: sun.sends }));
}

const airWindow = (address: string, air: Air, gases: NonNullable<Planet['gases']>, gravityMS2: number, wetSurface: boolean): NonNullable<DesignSky['air']> => ({
  kind: 'air-windows', address, areaM2: 1, observerAltitudeM: 0, surfacePressurePa: air.pressurePa, gravityMS2,
  temperatureK: air.temperatureK, gases, dustDepthV: air.dust.depth, wetSurface,
});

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
    return succeeded({ sphere, design: { radiusM: sphere.radiusM, stars: starsOver(design, sphere, asked.moment),
      air: air && gases && airWindow(address, air, gases, sphere.land.gravity, wetSurface) } });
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

// source: cloud/space-stations globes/globe.rs, thin air over 8.4 km
const RING_THIN_M = 8400;
function shares(bands: Bands, [red, green, blue]: readonly [number, number, number]): Vector3 {
  const [long, middle, short] = rgbInBands(bands, linearRgb(red, green, blue));
  return [long, middle, short];
}

export async function lightHere(take: Take, asked: PlaceAsked): ReturnType<typeof lightAtBody> {
  const face = await take('light');
  if (!face.ok) return face;
  const parts = placeParts(asked.address);
  const design = parts.ok && designNamed(parts.value.galaxy);
  if (!parts.ok || !design) return lightAtBody(face.value, asked);
  const unlanded = design.scene.spheres.find(({ id, land, air, planet }) => id === parts.value.body && (planet?.giant || !land && !air));
  if (unlanded) {
    // source: made-stage.ts, the body that carries the scene of a ring lies far below it, and its air stands on the floor where the scene has its origin
    const floorM = unlanded.ringWorld ? len(unlanded.position) : unlanded.radiusM;
    return lightAtBody(face.value, asked, { radiusM: floorM, stars: starsOver(design, unlanded, asked.moment),
      landing: unlanded.ringWorld && (bands => ({ through: shares(bands, unlanded.ringWorld!.through), sky: shares(bands, unlanded.ringWorld!.sky), scaleM: RING_THIN_M })),
      aroundNmgy: unlanded.studio && (bands => studioLight(unlanded.studio!, bands)) });
  }
  const lit = await pictureSphere(take, asked, parts.value);
  return lit.ok ? lightAtBody(face.value, asked, lit.value.design) : lit;
}
