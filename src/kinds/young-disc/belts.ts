/**
 * Debris belts and the dust between the planets of old systems, as cloud/discs-systems drew them: photoreal/tools/objects/discs-systems/belts.py, its four of `debris` and the three old ages of the
 * system of `ages` (sheets.py; key 79). The march is kinds/young-disc/shaders/belts.wgsl. Lengths in au, right-handed axes. Light in the old unit (optics.ts).
 */
import { Table } from '../../engine/table';
import noiseWgsl from './shaders/noise.wgsl?raw';
import layerWgsl from './shaders/layer.wgsl?raw';
import beltsWgsl from './shaders/belts.wgsl?raw';
import { resolveWgslModule } from '../../engine/gpu/wgsl-modules';
import type { V3 } from '../../core/sunlight';
import { starSpec } from './optics';
import type { Belts } from '../../universe/systems/belts';

export const beltReach = (b: Belts) => 6 * Math.max(...b.belts.map(x => x[0]!));
/** Struct Belts of kinds/young-disc/shaders/belts.wgsl. */
export const BeltRows = new Table('BELTS', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'],
  star: ['r', 'g', 'b', 'reach'], warm: ['r', 'g', 'b', 'light'], wave: ['r', 'g', 'b'], unit: ['r', 'g', 'b'], turn: ['done:u32', 'first:u32', 'count:u32', 'steps:u32'], all: 16 } as const);
export const beltsCode = () => resolveWgslModule('kinds/young-disc/shaders/belts.wgsl', { 'kinds/young-disc/shaders/belts.wgsl': beltsWgsl, 'kinds/young-disc/shaders/noise.wgsl': noiseWgsl, 'kinds/young-disc/shaders/layer.wgsl': layerWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
export function beltNumbers(b: Belts, um: readonly number[], e: { near: V3; away: number; right: V3; up: V3; fwd: V3; pixel: number; width: number; height: number }): { data: Float32Array<ArrayBuffer>; unit: number[] } {
  const star = starSpec({ ...b, rim: 0 }, um).map(x => 4 * Math.PI * x), warm = um.map(u => 14387.769 / u / 5772), inner = Math.min(...b.belts.map(x => x[14] ? x[13]! : .3 * x[0]!)), deep = b.belts.reduce((a, x) => a + (x[14] ? 100 * x[7]! : 4 * x[7]!), 0), T = 278.3 * b.lum ** .25 / Math.sqrt(inner);
  // The unit: a power of two from the most that light so deep, so near the star, can send.
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(deep * (star[c]! / inner ** 2 + Math.expm1(warm[c]!) / Math.expm1(Math.min(700, warm[c]! * 5772 / T))))) - 13));
  return { unit, data: BeltRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height },
    star: { ...rgb(star), reach: beltReach(b) }, warm: { ...rgb(warm), light: b.lum ** .25 }, wave: rgb(um), unit: rgb(unit), turn: { done: 0, first: 0, count: b.belts.length, steps: b.steps }, all: [...b.belts.flat(), ...Array<number>(64).fill(0)].slice(0, 64) }).data as Float32Array<ArrayBuffer> };
}
