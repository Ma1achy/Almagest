import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { f16BitsToF32 } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/half';
import { rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { pnTexels } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/texels';
import { marchFilled } from '../../../../../../src/engine/render/volume/nebulae/filled';
import { makeFilled } from '../../../../../../src/engine/render/volume/nebulae/jobs';
import { runGpuPicture } from '../../picture/wgsl-run';
import { traceReference } from '../../../../../../src/engine/render/picture/reference';
import { chordCode } from '../../../../makers/cosmos/galaxy/physics/planetary/chords';
import { giver, sceneOf, whole } from './scene';

const RAYS = 200, FAR = 1e4;
it('gives each line of sight through a planetary nebula the light that the old march gave it', () => {
  const off: number[] = [];
  for (const seed of [70, 24, 17]) {
    const old = pnTexels(seed, 32, 20), R = old.rOutPc;
    const rays = Float32Array.from({ length: 4 * RAYS }, (_, i) => [R * (2 * rnd(seed, i) - 1) * .7, R * (2 * rnd(seed, i) - 1) * .7, R / 40, .5][i % 4]!);
    const grid = Float32Array.of(old.n + 2, old.n + 2, old.m, R, 0, 0, old.n, old.m, old.rmsPc, 0, 0, 0), said = rays.slice();
    new WgslExec(new WgslParser().parse(chordCode)).dispatchWorkgroups('main', [RAYS, 1, 1], { 0: { 0: grid, 1: Float32Array.from(old.texels, f16BitsToF32), 2: said } });
    const made = makeFilled({ seed, n: 32, m: 20 }), nebula = giver({ ...made, coarse: false }), before = said.map(x => x * R * R), most = Math.max(...before);
    expect(most).toBeGreaterThan(0);
    for (let i = 0; i < RAYS; i++) {
      const lit = marchFilled(nebula, [rays[4 * i]! / R, rays[4 * i + 1]! / R, -FAR], [0, 0, 1], FAR * 40), long = lit ? (lit.toM - lit.fromM) / lit.emission.length : 0;
      for (let c = 0; c < 3; c++) off.push(Math.abs((lit?.emission.reduce((sum, e) => sum + e[c]! * long, 0) ?? 0) * made.reach ** 2 - before[4 * i + c]!) / most);
    }
  }
  console.info('filled, old against new, largest difference over the peak', Math.max(...off));
  expect(Math.max(...off)).toBeLessThan(1e-3);
}, 60000);

it('draws the same nebula on the chip and on the processor', () => {
  const made = makeFilled({ seed: 70, n: 32, m: 20 }), scene = sceneOf(giver(made), 8, 9);
  const chip = runGpuPicture(scene).radianceWm2Sr, hand = traceReference(scene).radianceWm2Sr, most = Math.max(...hand);
  expect(most).toBeGreaterThan(0);
  expect(whole(chip) / whole(hand)).toBeCloseTo(1, 1.7);
  chip.forEach((x, i) => expect(Math.abs(x - hand[i]!) / most).toBeLessThan(.01));
}, 60000);
