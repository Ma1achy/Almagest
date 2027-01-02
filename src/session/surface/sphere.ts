import { convert } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import type { Bands } from '../../core/physics/light/emission/bands';
import { turnedFrame, type Sphere } from '../../engine/simulate/worlds/scene';
import type { Moment } from '../../universe/time/clock';
import type { Air } from '../../makers/land/planet-sites/air';
import { WORLDS, airOf, type Planet } from '../../makers/land/planet-sites/living/record';
import { studioLight } from '../../makers/built/made/bright';
import type { DesignSky } from '../../makers/shared/light/sources/design';
import { lightAtBody } from '../../engine/render/matter/surface/answers';
import { designSoon } from '../worlds/design/soon';
import type { Design } from '../worlds/design/scene';
import { placeKey, placeParts, type PlaceParts } from '../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { surfaceWith } from '../deep-field/dated-surface';
import { atPlace } from '../../engine/run/fields/addressed';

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
  const design = await designSoon(parts.galaxy);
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
  if (body.make === 'giant' || body.make === 'neptune') return succeeded({ sphere: surfaceWith(system.system, body) });
  const land = await atPlace(take, 'world-land', asked);
  return land.ok ? succeeded({ sphere: surfaceWith(system.system, body, land.value.recipe) }) : land;
}

export async function lightHere(take: Take, asked: PlaceAsked, bands?: Bands): ReturnType<typeof lightAtBody> {
  const face = await take('light');
  if (!face.ok) return face;
  const parts = placeParts(asked.address);
  const design = parts.ok ? await designSoon(parts.value.galaxy) : undefined;
  if (!parts.ok || !design) return lightAtBody(face.value, asked, undefined, bands);
  const unlanded = design.scene.spheres.find(({ id, land, planet }) => id === parts.value.body && (planet?.giant || !land));
  if (unlanded) {
    const air = airOf(WORLDS.wet), { gases } = WORLDS.wet;
    // source: cloud/space-stations great-ring.json, the turn of a ring stands for weight, so that its air thins upward as that of a planet does
    const { air: own, groundDesign, gravity } = unlanded;
    const above = unlanded.ringWorld ? air && gases && airWindow(asked.address, air, gases, 9.81, true)
      : own && groundDesign?.gases && gravity !== undefined ? airWindow(asked.address, own, groundDesign.gases, gravity, groundDesign.wetSurface) : undefined;
    return lightAtBody(face.value, asked, { radiusM: unlanded.radiusM, stars: starsOver(design, unlanded, asked.moment), air: above,
      aroundNmgy: unlanded.studio && (bands => studioLight(unlanded.studio!, bands)) }, bands);
  }
  const lit = await pictureSphere(take, asked, parts.value);
  return lit.ok ? lightAtBody(face.value, asked, lit.value.design, bands) : lit;
}
