import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { gravityM3KgS2, solarLuminosityW } from '../../../../../src/core/physics/constants';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { radiusMFromPower } from '../../../../../src/core/physics/light/stellar';
import { linesSeen } from '../../../../../src/core/physics/light/emission/seen-lines';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { BIRTH_KINDS, birthOf } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { takenSunsOf } from '../../../../../src/makers/cosmos/discs/slow-winds';
import { birthRecordFromHostDisc } from '../../../../../src/kinds/cosmos/birth-disc/from-birth';
import { CELLS_HELD } from '../../../../../src/kinds/cosmos/birth-disc/volume/dust';
import { birthHost, birthPart, type DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import { discRows } from '../../../../../src/kinds/cosmos/birth-disc/volume/rows';
import { reachAu, windLight } from '../../../../../src/kinds/cosmos/birth-disc/volume/winds';
import { systemAt } from '../../../../../src/universe/births/face';
import { AU } from '../../../../../src/universe/systems/record';
import { drawSplit } from '../../../engine/render/picture/split';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const host = valueOf(systemAt({ seed: 23, mass: 1, age: 2e-3, metals: 0, stars: 1 }, 0n)).discs.find(({ hasDisc, alive }) => hasDisc && alive)!, disc = birthRecordFromHostDisc(host), W = 128;
const near: Bands = { channels: [[[2.15, 1]], [[2.12, 1]], [[1.65, 1]]], widths: [.1, .02, .1], z: 0 } as unknown as Bands;

it('takes the light of its winds from what the star takes in, within what is measured', () => {
  expect(host.jet.active).toBe(true);
  // source: arXiv:1608.06992, 10^-6.2 to 10^-3.8 suns
  expect(disc.winds!.oxygenSuns).toBeGreaterThan(6e-7);
  expect(disc.winds!.oxygenSuns).toBeLessThan(1.6e-4);
  expect(birthRecordFromHostDisc({ ...host, jet: { ...host.jet, active: false } }).winds).toBeUndefined();
});

it('gives the winds to every disc with a jet, whether it was grown or is named, and to no other', () => {
  const named = BIRTH_KINDS.map(kind => birthOf(kind)), with_ = named.filter(({ winds }) => winds);
  expect(with_.map(({ kind }) => kind).sort()).toEqual(named.filter(({ jet }) => jet).map(({ kind }) => kind).sort());
  expect(with_).toHaveLength(5);
  for (const { winds } of with_) { expect(winds!.oxygenSuns).toBeGreaterThan(6e-7); expect(winds!.oxygenSuns).toBeLessThan(1.6e-4); }
  // source: planet-forming-disc.ts, the record of this one names no cone of H2
  expect(with_.filter(({ winds }) => !winds!.hydrogenSuns).map(({ kind }) => kind)).toEqual(['broken-2']);
  const { jet, hostMassKg, stellarLuminosityWatts, effectiveTemperatureK } = host, radiusM = radiusMFromPower(stellarLuminosityWatts, effectiveTemperatureK);
  expect(takenSunsOf(jet.lineLuminositySuns) / (.8 * gravityM3KgS2 * hostMassKg * 10 * jet.massFluxKgPerS / radiusM / solarLuminosityW)).toBeCloseTo(1, 1);
});

it('shows each wind in the band of its line, and neither between the lines', () => {
  const narrow = (um: number): Bands => ({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]], widths: [.01, .01, .01], z: 0 }) as unknown as Bands, at = (um: number) => { const { oxygen, hydrogen } = windLight(disc, narrow(um))!; return [oxygen[1]!, hydrogen[1]!]; };
  expect(at(.63)[0]).toBeGreaterThan(0);
  expect(at(.63)[1]).toBe(0);
  expect(at(2.12)[1]).toBeGreaterThan(0);
  expect(at(2.12)[0]).toBe(0);
  expect(at(4.69)[1]).toBeGreaterThan(0);
  expect(at(1.2)).toEqual([0, 0]);
});

it.runIf(able)('sends out the light of its hollow wind and no more, from a cone that is dark along its axis', () => {
  const flat = new FlatScene(), frame = childFrame(universeFrame(), { id: 'young', kind: 'system', unitPc: PC_PER_KM / 1000 }), space = flat.spaces[flat.space(frame)]! as DiscSpace, [radii, rows, round] = CELLS_HELD.shape, channels = valueOf(channelsOf(near));
  const block = { key: 'none', revision: 1, data: new Float32Array(2 * radii * rows * round) };
  flat.volumes.hold(block);
  space.birthDiscs = [{ address: 'disc', centre: [0, 0, 0], halfUnits: reachAu(disc) * AU, rows: { key: 'rows', revision: 1, ...discRows({ birth: { ...disc, rim: undefined }, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], centre: [0, 0, 0], bands: near, grid: { sand: false, shape: CELLS_HELD.shape, data: block.data, block } }) } }];
  const awayM = 1e5 * AU, focalPx = W * awayM / (3000 * AU), scene = new LightScene({ width: W, height: W, focalPx }, near, channels), row = Float32Array.from(defaultViewRows(scene.view)), eyeM: Vector3 = [awayM, 0, 0];
  valueOf(birthHost().giveLight!({ scene: flat } as never, scene, channels));
  row.set(eyeM); row.set([0, 1, 0], 8); row.set([0, 0, -1], 12); row.set([1, 0, 0], 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [birthPart], runs: 1 }), at = (x: number, y: number) => out[12 * (y * W + x) + 1]!;
  let sum = 0;
  for (let p = 0; p < W * W; p++) sum += out[12 * p + 1]! * (awayM / focalPx) ** 2;
  const whole = linesSeen(near, [[2.12183, .67], [4.6947, .33]], disc.winds!.hydrogenSuns * solarLuminosityW / (4 * Math.PI))[1]! * channels.wm2PerNmgy[1]!;
  expect(sum / whole).toBeGreaterThan(.85);
  expect(sum / whole).toBeLessThan(1.15);
  // source: OURS, no edge in the light where the dust of the disc ends, half a wind beyond it
  const past = (au: number) => at(W / 2 + Math.round(.62 * au / 3000 * W), W / 2 - Math.round(.78 * au / 3000 * W));
  expect(past(800)).toBeGreaterThan(.2 * past(500));
  const high = W / 2 - 8, rows8 = Array.from({ length: W / 2 }, (_, x) => at(W / 2 + x, high));
  expect(Math.max(...rows8)).toBeGreaterThan(1.3 * rows8[0]!);
}, 300_000);
