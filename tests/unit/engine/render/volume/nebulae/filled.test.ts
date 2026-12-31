import { expect, it } from 'vitest';
import { makeFilledGas, zonesFor } from '../../../../../../src/engine/render/volume/nebulae/filled/gas';
import { drawNebula, nebulaMap } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { able } from '../../../../helpers/native';
import { buildFilled } from './filled-native';
import { drawn, unitPower, walkRays, wholeLight } from './run';

const FAR = 1e3, SIZE = { n: 64, m: 32 };
const made = (seed: number) => {
  const gas = makeFilledGas({ seed, ...SIZE }), map = buildFilled(gas), texels = new Uint32Array(map.block.data.buffer as ArrayBuffer);
  return { gas, map, texels, nebula: drawn(map.shape, { filled: gas, groupsW: unitPower, dustToGas: 1 }) };
};

it.runIf(able)('gives a planetary nebula the light of the law it is drawn from', () => {
  for (const seed of [2, 24]) {
    const { map: { shape } } = made(seed), { totals } = nebulaMap(drawNebula(seed), SIZE.n, SIZE.m);
    if (!('whole' in shape)) throw Error('A ball of gas');
    expect(shape.whole[1] / totals[1]).toBeGreaterThan(.85);
    expect(shape.whole[1] / totals[1]).toBeLessThan(1.15);
  }
}, 60000);

it.runIf(able)('sends out no more than the whole light of a planetary nebula, and its dust and globules hold back a part', () => {
  const { map, texels, nebula, gas } = made(24), [, hydrogen] = wholeLight(nebula, texels, 60, gas.reach, map);
  expect(hydrogen).toBeGreaterThan(.6);
  expect(hydrogen).toBeLessThan(1.1);
  const [middle] = walkRays(nebula, texels, [{ eye: [.1, .1, -100], way: [0, 0, 1] }], 1e-4, { sheet: map });
  expect(middle!.depth).toBeGreaterThan(1e-3);
}, 60000);

it.runIf(able)('breaks when one line of its shader is broken', () => {
  const { map, texels, nebula } = made(24), rays = [{ eye: [.3, .2, -FAR] as [number, number, number], way: [0, 0, 1] as [number, number, number] }];
  const [right] = walkRays(nebula, texels, rays, 1e-5, { sheet: map }), [wrong] = walkRays(nebula, texels, rays, 1e-5, { sheet: map, edit: code => code.replace('PN_POWER: f32 = 1.3', 'PN_POWER: f32 = 1.1') });
  expect(Math.abs(wrong!.light[1] / right!.light[1] - 1)).toBeGreaterThan(.02);
}, 60000);

it('widens the zone of [O III] to the light that the catalogue gives, and leaves the helium within its own', () => {
  const N = drawNebula(24), lines = (of: typeof N) => { const { totals: [oxygen, hydrogen,, helium] } = nebulaMap(of, 16, 20); return { oxygen: .749 * oxygen / hydrogen, helium: helium / hydrogen }; };
  const [little, much] = [1, 2].map(want => lines(zonesFor(N, want)));
  expect(little!.oxygen).toBeCloseTo(1, 1);
  expect(much!.oxygen).toBeCloseTo(2, 1);
  expect(Math.abs(much!.helium / little!.helium - 1)).toBeLessThan(.25);
});
