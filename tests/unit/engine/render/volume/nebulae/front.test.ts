import { expect, it } from 'vitest';
import { packFrontMap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/map';
import { frontOf, octDirection, type FrontAsk } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/ask';
import { fbm, rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { makeFront } from '../../../../../../src/engine/render/volume/nebulae/make';
import { able } from '../../../../helpers/native';
import { walkHii } from './old-front';
import { drawn, walkRays, wholeLight } from './run';

const D = 24, RADII = 24, FAR_PC = 60, LEAST_PC = .05;
const ln = Float32Array.from({ length: D * D * RADII }, (_, i) => {
  const d = octDirection(i % D, Math.floor(i / D) % D, D), r = LEAST_PC * (FAR_PC / LEAST_PC) ** ((Math.floor(i / D ** 2) + .5) / RADII);
  return 4 + 2.2 * fbm(d[0] * 1.5 + r / 30, d[1] * 1.5, d[2] * 1.5, 7, 3) - 1.2 * Math.max(0, d[2]);
});
const ask: FrontAsk = { photonsPerS: 1e50, ageMyr: 1.5, farPc: FAR_PC, leastPc: LEAST_PC, dustToGas: 1, directions: D, radii: RADII, edge: .4, mean: .6, meanLow: .3, ln };
const map = makeFront(ask, 64), old = packFrontMap(frontOf(ask, 64)), nebula = drawn(map);

it.runIf(able)('gives each line of sight through an ionised region the hydrogen light that the old walk gave it', () => {
  const far = 1e3, across = 40, off: number[] = [], R = old.meanR;
  const at = Array.from({ length: 300 }, (_, i) => [1.6 * (rnd(5, 2 * i) - .5), 1.6 * (rnd(5, 2 * i + 1) - .5)] as const);
  const was = at.map(([x, y]) => walkHii({ map: old }, [x * R, y * R, -far * R], [0, 0, 1], 0, Infinity, () => R / across, .35).pieces.reduce((sum, piece) => sum + piece.glow, 0) / old.qH * R * R);
  const now = walkRays(nebula, map.texels, at.map(([x, y]) => ({ eye: [x, y, -far], way: [0, 0, 1] })), 1 / across / far).map(({ light }) => light[1]);
  was.forEach((x, i) => off.push(Math.abs(x - now[i]!)));
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0), mean = sum(was) / off.length, middle = off.sort((a, b) => a - b)[off.length >> 1]!;
  expect(sum(now) / sum(was)).toBeGreaterThan(.85);
  expect(sum(now) / sum(was)).toBeLessThan(1.15);
  expect(middle / mean).toBeLessThan(.12);
}, 60000);

it.runIf(able)('gives off no more than the whole hydrogen light of a region, and its walls hold dust', () => {
  const [, hydrogen] = wholeLight(nebula, map.texels, 80, 1.3 * map.widest);
  expect(hydrogen).toBeGreaterThan(.6);
  expect(hydrogen).toBeLessThan(1.05);
  const [dusty] = walkRays({ ...nebula, dustToGas: 1 }, map.texels, [{ eye: [.1, .1, -100], way: [0, 0, 1] }], 1e-4);
  expect(dusty!.depth).toBeGreaterThan(.01);
}, 60000);
