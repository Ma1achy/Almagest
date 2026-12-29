/** The settings of march/field.wgsl: what core/src/clouds.rs works out in 64 bits for a place, cut so that 32 bits hold it. Lengths in km, axes the planet's. */
import field from './field.wgsl?raw';
import march from './march.wgsl?raw';
import picture from './picture.wgsl?raw';
import points from './points.wgsl?raw';
import layers from './layers.wgsl?raw';
import layerPoints from './layer-points.wgsl?raw';
import rays from './rays.wgsl?raw';
import sweep from './sweep-half.wgsl?raw';
import { marchShine, marchTowers, withTowers } from './grown';

export type V3 = readonly [number, number, number];
export const SKY_BYTES = 416, SHEETS = 2, WORDS = 8;
/** `grown`: with clouds grown in voxels (grown.ts). */
export const fieldCode = (grown = false) => grown ? withTowers(field) : field, marchCode = (grown = false, lit = false) => `${fieldCode(grown)}\n${lit ? marchShine(marchTowers(march)) : grown ? marchTowers(march) : march}`, pointsCode = (grown = false) => `${fieldCode(grown)}\n${points}`, layersCode = () => `${field}\n${layers}\n${layerPoints}`, raysCode = () => `${field}\n${march}\n${rays}`, /** `lit`: and with their own light. */
  pictureCode = (grown = false, lit = false) => `${marchCode(grown, lit)}\n${picture}`, sweepCode = () => sweep;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** East and north at a direction (weather.rs `frame`). */
export const frameAt = (d: V3): [V3, V3] => { const r = Math.max(Math.hypot(d[0], d[1]), 1e-9), e: V3 = [-d[1] / r, d[0] / r, 0]; return [e, cross(d, e)]; };
export interface SheetAt { c: V3; half: number; size: number }
/** Numbers of a page's clear table (`Page::bound`). */
export const spanCount = (size: number) => [8, 32, 128].reduce((s, b) => s + 8 * (Math.floor(size / b) + 1) ** 2, 0);
const whole = (x: number) => x - 16 * Math.floor(x / 16);
/** Where the second page's words begin: after the three buffers of the first, in one of its own (field.wgsl `eight`). */
export const WIDE_WORD = 3 * 2 ** 25;
/** `eye`: direction of the point under it. `sheets`: finest first. `flow`: wind that carries the billows, km an hour; `hours` of the weather's clock, which stands at 48 for the block as it is. */
export function skyWords(o: { radiusKm: number; topKm: number; hours: number; eye: V3; flow: V3; sheets: readonly SheetAt[] }): ArrayBuffer {
  if (o.sheets.length > SHEETS) throw new Error(`the march holds ${SHEETS} pages`);
  const b = new ArrayBuffer(SKY_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), R = o.radiusKm, gone = o.hours - 48, on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([R, o.topKm, gone]); u[3] = o.sheets.length; f.set([...E, 0, ...N, 0, ...Z, 0], 4);
  let span = 0;
  o.sheets.forEach((s, i) => { const [e, n] = frameAt(s.c), at = 16 + 20 * i; f.set([...on(s.c), dot(s.c, Z) * R, ...on(e), dot(e, Z) * R, ...on(n), dot(n, Z) * R, 2 * s.half / s.size, s.size / 2, 0, 0], at); u.set([i * WIDE_WORD, span, s.size, 0], at + 16); span += spanCount(s.size); });
  const puff = Z.map((z, k) => z * R - o.flow[k]! * gone - 3.6 * gone * z), ice = Z.map((z, k) => z * R - o.flow[k]! * gone);
  for (let i = 0, l = 3.4; i < 8; i++, l /= 2.05) f.set([whole((0.8 * puff[0]! + 0.6 * puff[1]!) / l + 5.1 * i), whole((0.8 * puff[1]! - 0.6 * puff[0]!) / l), whole(puff[2]! / l - 3.3 * i), 1 / l], 56 + 4 * i);
  for (let i = 0, l = 5.2; i < 4; i++, l /= 2.1) f.set([whole(ice[0]! / l + 3.7 * i), whole(ice[1]! / l), whole(ice[2]! / l), 1 / l], 88 + 4 * i);
  return b;
}
/** A place on the planet in the frame of march/field.wgsl, from the sphere under the eye. */
export function inFrame(eye: V3, radiusKm: number, d: V3, height: number): V3 { const [E, N] = frameAt(eye), r = radiusKm + height; return [dot(d, E) * r, dot(d, N) * r, dot(d, eye) * r - radiusKm]; }

export interface VolAt { c: V3; half: number; cells: number; levels: number; top: number }
export const MARCH_BYTES = 192;
/** Struct March of march.wgsl. `star`: toward it, planet axes. `quality`: 1 as in the old pictures. `vols`: stored depth toward the star, fine to coarse. */
export function marchWords(o: { radiusKm: number; eye: V3; star: V3; quality: number; vols: readonly VolAt[] }): ArrayBuffer {
  if (o.vols.length > 2) throw new Error('the march holds two blocks of depth');
  const b = new ArrayBuffer(MARCH_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([...on(o.star), 0, o.quality]); u[5] = o.vols.length;
  let first = 0;
  o.vols.forEach((v, i) => { const [e, n] = frameAt(v.c), at = 8 + 20 * i; f.set([...on(e), dot(e, Z) * o.radiusKm, ...on(n), dot(n, Z) * o.radiusKm, ...on(v.c), dot(v.c, Z) * o.radiusKm, 2 * v.half / v.cells, v.cells / 2, v.top, 0], at); u.set([first, v.cells, v.levels, 0], at + 16); first += v.cells * v.cells * v.levels; });
  return b;
}

/** The ten bands of the old table (export_air.py), um. */
export const BANDS_UM: readonly number[] = Array.from({ length: 10 }, (_, i) => 0.39 + 0.31 * i / 9);
/** Share of each band in a channel of the picture: its wavelengths where they were sent out, each between the two bands beside it. Beyond the table's ends the last band stands. */
export function bandShares(list: readonly (readonly [um: number, weight: number])[], z = 0): number[] {
  const o = new Array<number>(10).fill(0), all = list.reduce((s, [, w]) => s + w, 0); if (!(all > 0)) return o;
  for (const [um, w] of list) { const x = Math.min(Math.max((um / (1 + z) - BANDS_UM[0]!) / 0.31 * 9, 0), 9), i = Math.min(Math.floor(x), 8); o[i]! += w / all * (1 - x + i); o[i + 1]! += w / all * (x - i); }
  return o;
}
export const PICTURE_BYTES = 304, PICTURE_LAYERS = 5;
/** Struct Picture of picture.wgsl. `axes`: right, down and back of the view, planet axes; `at`: direction of the point under the eye, `altKm` over the sphere; `held`: rays the planes hold; `weigh`: as how many they count, where not as that many; `slot`: place of the tile on the sheet; `ends`: the trace's distances are of this view; `hills`: share of the ground's height at which a ray ends (place.ts hillsAt). */
export function pictureWords(o: { at: V3; altKm: number; axes: readonly [V3, V3, V3]; focalPx: number; width: number; height: number; held: number; /** Number of the ray, where not as many as are held. */ nth?: number; /** The picture before a moving view, of the same size, and the share that a new ray counts for beside it. */ was?: { at: V3; altKm: number; axes: readonly [V3, V3, V3]; share: number; radiusKm: number }; /** One pixel of each four is traced (picture.wgsl `keep`). */ thin?: boolean; weigh?: number; slot?: number; x: number; y: number; ends: boolean; hills?: number; shares: readonly (readonly number[])[] }): ArrayBuffer {
  const b = new ArrayBuffer(PICTURE_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.at, [E, N] = frameAt(Z), on = (v: V3): V3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([...on(o.axes[0]), o.focalPx, ...on(o.axes[1]), o.width, ...on(o.axes[2]), o.height, 0, 0, o.altKm, o.weigh ?? o.held]); u.set([o.x, o.y, o.nth ?? o.held, (o.ends ? 1 : 0) + 2 * (o.slot ?? 0)], 16);
  for (let l = 0; l < 10; l++) f.set([o.shares[0]![l]!, o.shares[1]![l]!, o.shares[2]![l]!], 20 + 4 * l); f[23] = o.hills ?? 1;
  if (o.thin) f[71] = 1;
  if (o.was) { const w = o.was, p = on(w.at).map(x => x * (w.radiusKm + w.altKm)); f.set([...on(w.axes[0]), 0, ...on(w.axes[1]), 0, ...on(w.axes[2]), o.thin ? 1 : 0, p[0]!, p[1]!, p[2]! - w.radiusKm, w.share], 60); }
  return b;
}
