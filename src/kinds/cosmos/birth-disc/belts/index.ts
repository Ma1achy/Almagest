import gradientWgsl from '../../../../core/random/gradient.wgsl?raw';
import { radiationUmK, occupation } from '../../../../core/physics/light/planck';
// source: cloud/discs-systems belts.py, sheets.py; au
import { Table } from '../../../../core/memory/table';
import noiseWgsl from '../noise.wgsl?raw';
import layerWgsl from '../layer.wgsl?raw';
import beltsWgsl from './index.wgsl?raw';
import phaseWgsl from '../../../../engine/render/shaders/phase.wgsl?raw';
import { resolveWgslModule } from '../../../../engine/render/gpu/wgsl-modules';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { starSpec } from '../optics';
import type { Belts } from '../../../../universe/systems/discs/belts';

export const beltReach = (b: Belts) => 6 * Math.max(...b.belts.map(x => x[0]!));
export const BeltRows = new Table('BELTS', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'],
  star: ['r', 'g', 'b', 'reach'], warm: ['r', 'g', 'b', 'light'], wave: ['r', 'g', 'b'], unit: ['r', 'g', 'b'], turn: ['done:u32', 'first:u32', 'count:u32', 'steps:u32'], all: 16 } as const);
export const beltsCode = () => resolveWgslModule('kinds/cosmos/birth-disc/belts/index.wgsl', { 'kinds/cosmos/birth-disc/belts/index.wgsl': beltsWgsl, 'kinds/cosmos/birth-disc/noise.wgsl': noiseWgsl, 'core/random/gradient.wgsl': gradientWgsl, 'kinds/cosmos/birth-disc/layer.wgsl': layerWgsl, 'engine/render/shaders/phase.wgsl': phaseWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
export function beltNumbers(b: Belts, um: readonly number[], e: { near: Vector3; away: number; right: Vector3; up: Vector3; fwd: Vector3; pixel: number; width: number; height: number }): { data: Float32Array<ArrayBuffer>; unit: number[] } {
  const star = starSpec({ ...b, rim: 0 }, um).map(x => 4 * Math.PI * x), warm = um.map(u => radiationUmK / u / 5772), inner = Math.min(...b.belts.map(x => x[14] ? x[13]! : .3 * x[0]!)), deep = b.belts.reduce((a, x) => a + (x[14] ? 100 * x[7]! : 4 * x[7]!), 0), T = 278.3 * b.lum ** .25 / Math.sqrt(inner);
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(deep * (star[c]! / inner ** 2 + occupation(warm[c]! * 5772 / T) / occupation(warm[c]!)))) - 13));
  return { unit, data: BeltRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height },
    star: { ...rgb(star), reach: beltReach(b) }, warm: { ...rgb(warm), light: b.lum ** .25 }, wave: rgb(um), unit: rgb(unit), turn: { done: 0, first: 0, count: b.belts.length, steps: b.steps }, all: [...b.belts.flat(), ...Array<number>(64).fill(0)].slice(0, 64) }).data as Float32Array<ArrayBuffer> };
}
