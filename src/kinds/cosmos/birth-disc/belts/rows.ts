import gradientWgsl from '../../../../core/random/gradient.wgsl?raw';
import radiationWgsl from '../../../../core/physics/light/planck.gen.wgsl?raw';
import ratioWgsl from '../../../../core/physics/light/emission/ratio.wgsl?raw';
import { solarTemperatureK } from '../../../../core/physics/constants';
import erfWgsl from '../../../../core/math/integration/erf.wgsl?raw';
import { radiationUmK, occupation } from '../../../../core/physics/light/planck';
import { Table } from '../../../../core/memory/table';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import fieldWgsl from './field.wgsl?raw';
import layerWgsl from '../layer.wgsl?raw';
import noiseWgsl from '../noise.wgsl?raw';
import phaseWgsl from '../../../../engine/render/shaders/phase.wgsl?raw';
import { resolveWgslModule } from '../../../../engine/render/gpu/wgsl-modules';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Room } from '../core';
import { sizes, small, starSpec } from '../optics';
import { FIELDS, type FieldKind, type FieldDisc } from '../../../../universe/systems/discs/field';

// source: field.py
const [SIG_S, SIG_L, RC, GAM, RIN, CAV, CAVD, H100, FLARE, HL, RMM, , , , , RENV, RHOENV, CC, CAVK, NOISE, ROUT, SEED, , SHARP] = Array.from({ length: 24 }, (_, i) => i) as number[] & { length: 24 };
export const fieldReach = (f: FieldDisc): number => f.p[ROUT!]!;
export const fieldNumbers = (f: FieldDisc): Float64Array<ArrayBuffer> => { const a = new Float64Array(41 + 4 * f.gaps.length); a.set(f.p); a[40] = f.gaps.length; f.gaps.forEach((g, i) => a.set(g, 41 + 4 * i)); return a; };
export const fieldRecord = (source: FieldKind | FieldDisc): FieldDisc => typeof source === 'string' ? FIELDS[source] : source;

export interface Plan { heat: Room; many: Room; samples: number; columns: { n: number; m: number; nf: number; seg: number }; packets: number; warm: number; fine: number }
export function planOf(source: FieldKind | FieldDisc): Plan {
  const round = typeof source !== 'string' || !source.startsWith('age-');
  const embedded = typeof source === 'string' ? source === 'class-0' : source.p[RHOENV!]! > 0;
  return { heat: [110, 72, 1], many: round ? [110, 80, 48] : [180, 120, 1], samples: round ? 3 : 5, columns: round ? { n: 240, m: 160, nf: 128, seg: 2 } : { n: 330, m: 288, nf: 1, seg: 3 }, packets: embedded ? 2.4e6 : 9e5, warm: round ? 4e4 : 8e4, fine: round ? .35 : .25 };
}
export const fieldOptics = (um: number): number[] => [...small(um), ...sizes(um, 1000)];
const WAVES = 46;
export function heatNumbers(f: FieldDisc): Float64Array<ArrayBuffer> { const um = Array.from({ length: WAVES }, (_, i) => .12 * (3000 / .12) ** (i / (WAVES - 1))); return Float64Array.from([...um, ...um.flatMap(fieldOptics), f.lum, f.teff]); }

export const FieldRows = new Table('FIELD', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'], star: ['r', 'g', 'b', 'reach'], warm: ['r', 'g', 'b', 'inner'], unit: ['r', 'g', 'b', 'step'],
  wide: ['small', 'large', 'radius', 'power'], tall: ['height', 'power', 'large', 'edge'], hole: ['radius', 'left', 'sharp', 'rough'], fall: ['far', 'dense', 'lands', 'open'], optics: 6, gaps: 12, columns: ['n', 'm', 'nf', 'own'], many: ['n', 'm', 'nf', 'own'], heat: ['n', 'm', 'nf', 'own'], turn: ['done:u32', 'first:u32', 'gaps:u32', 'sand:u32'], seed: ['seed', 'high'] } as const);
export const fieldCode = () => resolveWgslModule('kinds/cosmos/birth-disc/belts/field.wgsl', { 'core/math/integration/ray-step.wgsl': rayStepWgsl, 'core/physics/light/emission/ratio.wgsl': ratioWgsl, 'core/physics/light/planck.gen.wgsl': radiationWgsl, 'core/math/integration/erf.wgsl': erfWgsl, 'kinds/cosmos/birth-disc/belts/field.wgsl': fieldWgsl, 'kinds/cosmos/birth-disc/noise.wgsl': noiseWgsl, 'kinds/cosmos/birth-disc/layer.wgsl': layerWgsl, 'core/random/gradient.wgsl': gradientWgsl, 'engine/render/shaders/phase.wgsl': phaseWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! }), AUCM = 1.495978707e13;
export function fieldRows(source: FieldKind | FieldDisc, um: readonly number[], sand: boolean, e: { near: Vector3; away: number; right: Vector3; up: Vector3; fwd: Vector3; pixel: number; width: number; height: number }, plan = planOf(source)): { data: Float32Array<ArrayBuffer>; unit: number[] } {
  const f = fieldRecord(source), P = (i: number | undefined) => f.p[i!]!, star = starSpec({ ...f, rim: 0 }, um).map(x => 4 * Math.PI * x), warm = um.map(u => radiationUmK / u / solarTemperatureK), o = um.map(fieldOptics), glow = (T: number, c: number) => occupation(warm[c]! * 5772 / T) / occupation(warm[c]!);
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(Math.max(sand ? 0 : star[c]! / P(RIN) ** 2, glow(2000, c)))) - 14)), room = ([n, m, nf]: Room, own: number) => ({ n, m, nf, own });
  return { unit, data: FieldRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height }, star: { ...rgb(star), reach: P(ROUT) }, warm: { ...rgb(warm), inner: P(RIN) }, unit: { ...rgb(unit), step: sand ? .25 : plan.fine },
    wide: { small: P(SIG_S), large: P(SIG_L), radius: P(RC), power: P(GAM) }, tall: { height: P(H100), power: P(FLARE), large: P(HL), edge: P(RMM) }, hole: { radius: P(CAV), left: P(CAVD), sharp: P(SHARP), rough: P(NOISE) }, fall: { far: P(RENV), dense: P(RHOENV) * AUCM, lands: P(CC), open: P(CAVK) },
    optics: [0, 3].flatMap(k => o.flatMap(q => [q[k]!, q[k + 1]!, q[k + 2]!, 0])), gaps: [...f.gaps.flat(), ...Array<number>(48).fill(0)].slice(0, 48), columns: room([plan.columns.n, plan.columns.m, plan.columns.nf], .7), many: room(plan.many, .35), heat: room(plan.heat, .35),
    turn: { done: 0, first: 0, gaps: f.gaps.length, sand: Number(sand) }, seed: { seed: P(SEED), high: P(H100) * (P(RC) * .3 / 100) ** P(FLARE) / (P(RC) * .3) } }).data as Float32Array<ArrayBuffer> };
}
