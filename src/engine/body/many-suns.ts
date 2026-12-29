/**
 * Skies of cloud/many-suns (tools/objects/one-world/world/shots) over a coast of this engine: a moon before the sun, and two suns of different colour. The old coast was one place of an old world; here the
 * light stands over the cliff coast of the landforms, from the old height and with the old width, each sun where it stood beside the way one looks.
 */
import { SUN_RADIUS_M, AU_M, type BodyScene, type Sphere } from './scene';
import type { V3 } from '../../core/sunlight';
import { LAND_VIEWS, landScene } from '../../kinds/planet/land/views';

const RAD = Math.PI / 180, SUN_K = 5772;
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** `suns`: height, bearing to the right of where one looks, degrees; K; light over full sun. `moon`: how wide over the first sun, and how far its middle is off to the right and up, all in half widths of that sun. */
export interface OldSkyOver { suns: readonly (readonly [el: number, right: number, kelvin: number, light: number])[]; moon?: readonly [size: number, right: number, up: number]; pitch: number; /** Across a picture 16 by 9, degrees. */ wide: number; highM: number }
/** eclipse.rec and twosuns.rec: az 318 with the sun at 305, az 309 with suns at 303 and 309. In partial eclipse as crescent.png: the moon half way out. */
export const OLD_SKIES = {
  'eclipse-total': { suns: [[17, -13, SUN_K, 1]], moon: [1.045, 0, 0.01], pitch: 5, wide: 62, highM: 300 },
  'eclipse-close': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0, 0.01], pitch: 17, wide: 5, highM: 300 },
  'eclipse-diamond': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0.052, 0.01], pitch: 17, wide: 3, highM: 300 },
  'eclipse-crescent': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0.62, 0.2], pitch: 17, wide: 3, highM: 300 },
  // The orange one had a half width of .62 degrees and the white one .25, whatever light they gave. Here a sun of that heat and light is as wide as it must be: .35 and .17.
  'suns-two': { suns: [[2.6, -6, 3900, 0.36], [7.2, 0, 6400, 0.6]], pitch: 1.5, wide: 34, highM: 300 },
} as const satisfies Record<string, OldSkyOver>;
/** Half the width of a black sun that gives so much of the Sun's light, rad. */
export const halfWidth = (kelvin: number, light: number): number => Math.asin(SUN_RADIUS_M / AU_M * Math.sqrt(light) * (SUN_K / kelvin) ** 2);
/** A moon before a sun as one place sees it: how wide over that sun, and how far its middle is off to the right and up, in half widths of it. */
export function moonBefore(eye: V3, sun: Sphere, up: V3, [size, r, u]: readonly [size: number, right: number, up: number], farM = 3.8e8): Sphere {
  const to = sun.position.map((x, i) => x - eye[i]!), l = Math.hypot(...to), z = to.map(x => x / l) as unknown as V3, half = Math.asin(sun.radiusM / l), high = unit(up.map((x, i) => x - z[i]! * dot(up, z))), right = cross(z, high), w = unit(z.map((x, i) => x + Math.tan(half) * (r * right[i]! + u * high[i]!)));
  return { id: 'moon', position: eye.map((x, i) => x + farM * w[i]!) as unknown as V3, radiusM: farM * Math.sin(size * half), temperatureK: 0, albedo: 0.12 };
}
export function skyOver(id: string, s: OldSkyOver): BodyScene {
  const base = landScene(LAND_VIEWS.find(v => v.id === 'water-coast-air')!), world = base.spheres.find(x => x.id === 'world')!, old = base.look!;
  const up = unit(old.eye.map((x, i) => x - world.position[i]!)), f = unit(old.fwd.map((x, i) => x - up[i]! * dot(old.fwd, up))), right = cross(f, up), way = (el: number, az: number): V3 => [0, 1, 2].map(i => Math.cos(el * RAD) * (Math.cos(az * RAD) * f[i]! + Math.sin(az * RAD) * right[i]!) + Math.sin(el * RAD) * up[i]!) as unknown as V3;
  const eye = world.position.map((x, i) => x + (world.radiusM + s.highM) * up[i]!) as unknown as V3, on = (w: V3, far: number): V3 => eye.map((x, i) => x + far * w[i]!) as unknown as V3;
  const suns = s.suns.map(([el, az, kelvin, light], k): Sphere => {
    const far = (1 + 0.4 * k) * AU_M, w = way(el, az), z = unit(cross(w, up)), x = unit(cross(z, w)), radiusM = far * Math.sin(halfWidth(kelvin, light));
    // Its pole leans across the way one looks, so that rays and streamers stand to both sides.
    return { id: `sun ${'ab'[k]}`, position: on(w, far), radiusM, temperatureK: kelvin, star: { seed: 31 + k, gravity: 274 * (SUN_RADIUS_M / radiusM) ** 0.5, day: 2.19e6, axes: [...x, ...cross(z, x), ...z] } };
  });
  const moons: Sphere[] = [];
  if (s.moon) { const [size, r, u] = s.moon, [el, az, K, l] = s.suns[0]!, half = halfWidth(K, l), far = 3.8e8; moons.push({ id: 'moon', position: on(way(el + u * half / RAD, az + r * half / RAD / Math.cos(el * RAD)), far), radiusM: far * Math.sin(size * half), temperatureK: 0, albedo: 0.12 }); }
  const { exposed: _e, greyAt: _g, share: _s, film: _f, drew: _d, white: _w, ...plain } = base; void [_e, _g, _s, _f, _d, _w];
  return { ...plain, frame: { ...base.frame, id }, detailed: suns.length, seenIn: 'eye', look: { eye, fwd: way(s.pitch, 0), up: unit(up.map((x, i) => x - way(s.pitch, 0)[i]! * dot(up, way(s.pitch, 0)))), fov: 2 / RAD * Math.atan(Math.tan(s.wide * RAD / 2) * 9 / 16) }, spheres: [...suns, world, ...moons] };
}
export const SKY_NAMES: Readonly<Record<keyof typeof OLD_SKIES, string>> = { 'eclipse-total': 'Total eclipse over a coast', 'eclipse-close': 'Total eclipse, the gas about the sun', 'eclipse-diamond': 'Last bead of light before totality', 'eclipse-crescent': 'Sun as a crescent', 'suns-two': 'Two suns set over a coast' };
