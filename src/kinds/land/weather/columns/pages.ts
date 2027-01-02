import { CLOUD_VOX_MAX } from '../../../../engine/render/volume/clouds/pack';
import { broken } from '../../../../core/result';
import { eastNorth } from '../../../../core/physics/frames/stand';
import projection from './projection.wgsl?raw';
import sheets from './sheets.wgsl?raw';
import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import law from './column.wgsl?raw';
import entry from './tiles.wgsl?raw';

export type Vector3 = readonly [number, number, number];
export const COLUMN = 24, FINE = 38, INPUTS = FINE + 4;
export const TILE = 32, CYCLONE_WORDS = 16;
const storms = Array.from({ length: CLOUD_VOX_MAX - 1 }, (_, i) => `covers(P.grown[${i + 1}], at)`).join(' || ');
export const pageCode = `const GROWN = ${CLOUD_VOX_MAX}u; const K = ${COLUMN}u; const C = ${FINE}u;\n${projection.replace('// #place grownStorms', `return ${storms};`)}`;
export const columnCode = () => `${latticeWgsl}${pageCode}${sheets}${law}\n${entry}`;
interface Cover { c: Vector3; reachKm: number }
export interface Grown { readonly heaps?: Cover & { leastKm: number }; readonly storms: readonly Cover[] }
export interface PageAt { c: Vector3; half: number; size: number; radiusKm: number; hours: number; grown?: Grown | undefined }

interface Birth { age: number; w: number; id: number }
export function generations(hours: number, life: number): [Birth, Birth] {
  const h = life / 2, k = Math.floor(hours / h + 1e-9), one = (i: number): Birth => { const age = Math.max(hours - i * h, 0); return { age, w: Math.sin(Math.PI * age / life), id: i }; };
  return [one(k - 1), one(k)];
}
export function tileWords(x: number, y: number, wide: number, col = 0, row = 0, side = wide): ArrayBuffer {
  return Int32Array.of(x, y, wide, 0, col, row, side, 0).buffer;
}
export function pageWords(p: PageAt): ArrayBuffer {
  const b = new ArrayBuffer(16 * (8 + CLOUD_VOX_MAX)), f = new Float32Array(b), i = new Int32Array(b), [e, n] = eastNorth(p.c), day = generations(p.hours, 24), young = generations(p.hours, 6);
  f.set([...p.c, 2 * p.half / p.size, ...e, p.radiusKm, ...n]); i[11] = p.size;
  f.set(day.flatMap(g => [g.age, g.w]), 12); i.set([...day, ...young].map(g => g.id), 16); f.set(young.flatMap(g => [g.age, g.w]), 20);
  f.set([2.6, 1.7, 1, 0.6, 0.35].map(l => p.hours / l), 24);
  if (p.grown) {
    const { heaps, storms } = p.grown;
    if (storms.length >= CLOUD_VOX_MAX) broken('The sky must have room for its grown storms');
    // source: grow.rs Hold::has, chord of a unit sphere for an arc of reachKm.
    const put = ({ c, reachKm }: Cover, index: number) =>
      f.set([...c, 2 * Math.sin(reachKm / (2 * p.radiusKm))], 32 + 4 * index);
    if (heaps) {
      f[29] = heaps.leastKm;
      put(heaps, 0);
    }
    storms.forEach((cover, i) => put(cover, i + 1));
  }
  return b;
}
export function parted(inputs: Float32Array): { fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } {
  const n = inputs.length / INPUTS, fine = new Float32Array(n * FINE), land = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { fine.set(inputs.subarray(k * INPUTS, k * INPUTS + FINE), k * FINE); land.set(inputs.subarray(k * INPUTS + FINE, (k + 1) * INPUTS), k * 4); }
  return { fine, land };
}
