import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { broken } from '../../../../core/result';
// source: kinds/land/weather/rust/src/clouds/mod.rs; km
import fieldSource from './field.wgsl?raw';
const field = latticeWgsl + fieldSource;
import march from './integrate.wgsl?raw';
import phaseWgsl from '../../../../engine/render/shaders/phase.wgsl?raw';
import closureWgsl from '../../../../engine/render/volume/march/closure.wgsl?raw';
import picture from './picture.wgsl?raw';
import points from './points.wgsl?raw';
import layers from './layers.wgsl?raw';
import layerPoints from './layer-points.wgsl?raw';
import rays from './rays.wgsl?raw';
import sweep from './sweep.wgsl?raw';

export type Vector3 = readonly [number, number, number];
export const skyLayout = { SKY_BYTES: 416, SHEETS: 2, WORDS: 8 } as const;
export const { SKY_BYTES, SHEETS, WORDS } = skyLayout;
export const fieldCode = () => field, marchCode = () => `${phaseWgsl}\n${closureWgsl}\n${field}\n${march}`, pointsCode = () => `${field}\n${points}`, layersCode = () => `${field}\n${layers}\n${layerPoints}`, raysCode = () => `${phaseWgsl}\n${closureWgsl}\n${field}\n${march}\n${rays}`, pictureCode = () => `${phaseWgsl}\n${closureWgsl}\n${field}\n${march}\n${picture}`, sweepCode = () => sweep;
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const frameAt = (d: Vector3): [Vector3, Vector3] => { const r = Math.max(Math.hypot(d[0], d[1]), 1e-9), e: Vector3 = [-d[1] / r, d[0] / r, 0]; return [e, cross(d, e)]; };
export interface SheetAt { c: Vector3; half: number; size: number }
export const spanCount = (size: number) => [8, 32, 128].reduce((s, b) => s + 8 * (Math.floor(size / b) + 1) ** 2, 0);
const whole = (x: number) => x - 16 * Math.floor(x / 16);
export const WIDE_WORD = 3 * 2 ** 25;
export function skyWords(o: { radiusKm: number; topKm: number; hours: number; eye: Vector3; flow: Vector3; sheets: readonly SheetAt[] }): ArrayBuffer {
  if (o.sheets.length > SHEETS) broken(`the march holds ${SHEETS} pages`);
  const b = new ArrayBuffer(SKY_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), R = o.radiusKm, gone = o.hours - 48, on = (v: Vector3): Vector3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([R, o.topKm, gone]); u[3] = o.sheets.length; f.set([...E, 0, ...N, 0, ...Z, 0], 4);
  let span = 0;
  o.sheets.forEach((s, i) => { const [e, n] = frameAt(s.c), at = 16 + 20 * i; f.set([...on(s.c), dot(s.c, Z) * R, ...on(e), dot(e, Z) * R, ...on(n), dot(n, Z) * R, 2 * s.half / s.size, s.size / 2, 0, 0], at); u.set([i * WIDE_WORD, span, s.size, 0], at + 16); span += spanCount(s.size); });
  const puff = Z.map((z, k) => z * R - o.flow[k]! * gone - 3.6 * gone * z), ice = Z.map((z, k) => z * R - o.flow[k]! * gone);
  for (let i = 0, l = 3.4; i < 8; i++, l /= 2.05) f.set([whole((0.8 * puff[0]! + 0.6 * puff[1]!) / l + 5.1 * i), whole((0.8 * puff[1]! - 0.6 * puff[0]!) / l), whole(puff[2]! / l - 3.3 * i), 1 / l], 56 + 4 * i);
  for (let i = 0, l = 5.2; i < 4; i++, l /= 2.1) f.set([whole(ice[0]! / l + 3.7 * i), whole(ice[1]! / l), whole(ice[2]! / l), 1 / l], 88 + 4 * i);
  return b;
}
export function inFrame(eye: Vector3, radiusKm: number, d: Vector3, height: number): Vector3 { const [E, N] = frameAt(eye), r = radiusKm + height; return [dot(d, E) * r, dot(d, N) * r, dot(d, eye) * r - radiusKm]; }

export interface VolAt { c: Vector3; half: number; cells: number; levels: number; top: number }
export const MARCH_BYTES = 192;
export function marchWords(o: { radiusKm: number; eye: Vector3; star: Vector3; quality: number; vols: readonly VolAt[] }): ArrayBuffer {
  if (o.vols.length > 2) broken('the march holds two blocks of depth');
  const b = new ArrayBuffer(MARCH_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.eye, [E, N] = frameAt(Z), on = (v: Vector3): Vector3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([...on(o.star), 0, o.quality]); u[5] = o.vols.length;
  let first = 0;
  o.vols.forEach((v, i) => { const [e, n] = frameAt(v.c), at = 8 + 20 * i; f.set([...on(e), dot(e, Z) * o.radiusKm, ...on(n), dot(n, Z) * o.radiusKm, ...on(v.c), dot(v.c, Z) * o.radiusKm, 2 * v.half / v.cells, v.cells / 2, v.top, 0], at); u.set([first, v.cells, v.levels, 0], at + 16); first += v.cells * v.cells * v.levels; });
  return b;
}

// source: export_air.py
export const PICTURE_BYTES = 240, PICTURE_LAYERS = 5;
export function pictureWords(o: { at: Vector3; altKm: number; axes: readonly [Vector3, Vector3, Vector3]; focalPx: number; width: number; height: number; held: number; weigh?: number; slot?: number; x: number; y: number; ends: boolean; hills?: number; shares: readonly (readonly number[])[] }): ArrayBuffer {
  const b = new ArrayBuffer(PICTURE_BYTES), f = new Float32Array(b), u = new Uint32Array(b), Z = o.at, [E, N] = frameAt(Z), on = (v: Vector3): Vector3 => [dot(v, E), dot(v, N), dot(v, Z)];
  f.set([...on(o.axes[0]), o.focalPx, ...on(o.axes[1]), o.width, ...on(o.axes[2]), o.height, 0, 0, o.altKm, o.weigh ?? o.held]); u.set([o.x, o.y, o.held, (o.ends ? 1 : 0) + 2 * (o.slot ?? 0)], 16);
  for (let l = 0; l < 10; l++) f.set([o.shares[0]![l]!, o.shares[1]![l]!, o.shares[2]![l]!], 20 + 4 * l); f[23] = o.hills ?? 1;
  return b;
}
