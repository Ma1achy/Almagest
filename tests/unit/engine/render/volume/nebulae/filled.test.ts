import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { f16BitsToF32 } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/half';
import { rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { pnTexels } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/texels';
import { makeFilled } from '../../../../../../src/engine/render/volume/nebulae/make';
import { able } from '../../../../helpers/native';
import { chordCode } from '../../../../makers/cosmos/galaxy/physics/planetary/chords';
import { drawn, walkRays, wholeLight } from './run';

const RAYS = 200, FAR = 1e3;
it.runIf(able)('gives each line of sight through a planetary nebula the light that the old march gave it', () => {
  const off: number[] = [];
  for (const seed of [70, 24, 17]) {
    const old = pnTexels(seed, 32, 20), R = old.rOutPc;
    const rays = Float32Array.from({ length: 4 * RAYS }, (_, i) => [R * (2 * rnd(seed, i) - 1) * .7, R * (2 * rnd(seed, i) - 1) * .7, R / 40, .5][i % 4]!);
    const grid = Float32Array.of(old.n + 2, old.n + 2, old.m, R, 0, 0, old.n, old.m, old.rmsPc, 0, 0, 0), said = rays.slice();
    new WgslExec(new WgslParser().parse(chordCode)).dispatchWorkgroups('main', [RAYS, 1, 1], { 0: { 0: grid, 1: Float32Array.from(old.texels, f16BitsToF32), 2: said } });
    const { map } = makeFilled({ seed, n: 32, m: 20 }), before = said.map(x => x * R * R), most = Math.max(...before);
    expect(most).toBeGreaterThan(0);
    const told = walkRays(drawn({ ...map, coarse: false }), map.texels,
      Array.from({ length: RAYS }, (_, i) => ({ eye: [rays[4 * i]! / R * map.reach, rays[4 * i + 1]! / R * map.reach, -FAR * map.reach], way: [0, 0, 1] })), 1 / 40 / FAR);
    told.forEach(({ light }, i) => { for (let c = 0; c < 3; c++) off.push(Math.abs(light[c]! * map.reach ** 2 - before[4 * i + c]!) / most); });
  }
  expect(Math.max(...off)).toBeLessThan(2e-3);
}, 60000);

it.runIf(able)('gives off the whole light of a planetary nebula, near as from afar', () => {
  const { map } = makeFilled({ seed: 70, n: 32, m: 20 }), nebula = drawn(map);
  for (const side of [14, 80]) for (const share of wholeLight(nebula, map.texels, side, 1.02 * map.reach)) expect(Math.abs(share - 1)).toBeLessThan(.06);
}, 60000);

it.runIf(able)('breaks when one line of its shader is broken', () => {
  const { map } = makeFilled({ seed: 70, n: 32, m: 20 }), nebula = drawn(map), rays = [{ eye: [.3, .2, -FAR] as [number, number, number], way: [0, 0, 1] as [number, number, number] }];
  const [right] = walkRays(nebula, map.texels, rays, 1e-5), [wrong] = walkRays(nebula, map.texels, rays, 1e-5, { edit: code => code.replace('PN_POWER: f32 = 1.3', 'PN_POWER: f32 = 1.1') });
  expect(Math.abs(wrong!.light[1] / right!.light[1] - 1)).toBeGreaterThan(.02);
}, 60000);
