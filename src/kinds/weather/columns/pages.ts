import law from './column.wgsl?raw';
import entry from './tiles.wgsl?raw';

export type Vector3 = readonly [number, number, number];
/** Numbers of a column; of the fine weather page at a texel, and with the land under it as the core hands them over. */
export const COLUMN = 24, FINE = 37, INPUTS = FINE + 4;
/** Texels across a tile. */
export const TILE = 32;
export const columnCode = () => `${law}\n${entry}`;
export interface PageAt { c: Vector3; /** half its width, km */ half: number; size: number; radiusKm: number; hours: number }

interface Birth { age: number; w: number; id: number }
export function generations(hours: number, life: number): [Birth, Birth] {
  const h = life / 2, k = Math.floor(hours / h + 1e-9), one = (i: number): Birth => { const age = Math.max(hours - i * h, 0); return { age, w: Math.sin(Math.PI * age / life), id: i }; };
  return [one(k - 1), one(k)];
}
export function pageWords(p: PageAt): ArrayBuffer {
  const b = new ArrayBuffer(160), f = new Float32Array(b), i = new Int32Array(b), [x, y, z] = p.c, r = Math.max(Math.hypot(x, y), 1e-9), e: Vector3 = [-y / r, x / r, 0], n: Vector3 = [y * e[2] - z * e[1], z * e[0] - x * e[2], x * e[1] - y * e[0]], day = generations(p.hours, 24), young = generations(p.hours, 6);
  f.set([...p.c, 2 * p.half / p.size, ...e, p.radiusKm, ...n]); i[11] = p.size;
  f.set(day.flatMap(g => [g.age, g.w]), 12); i.set([...day, ...young].map(g => g.id), 16); f.set(young.flatMap(g => [g.age, g.w]), 20);
  f.set([2.6, 1.7, 1, 0.6, 0.35].map(l => p.hours / l), 24);
  return b;
}
export function parted(inputs: Float32Array): { fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } {
  const n = inputs.length / INPUTS, fine = new Float32Array(n * FINE), land = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { fine.set(inputs.subarray(k * INPUTS, k * INPUTS + FINE), k * FINE); land.set(inputs.subarray(k * INPUTS + FINE, (k + 1) * INPUTS), k * 4); }
  return { fine, land };
}
