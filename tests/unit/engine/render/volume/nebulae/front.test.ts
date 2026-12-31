import { describe, expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import type { DrawnNebula, Words } from '../../../../../../src/engine/render/volume/nebulae/contract';
import { hasCrafted } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/crafted/index';
import { packFrontMap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/map';
import { frontOf, octDirection, type FrontAsk } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/ask';
import { octEncode } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/octa';
import { fbm, rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { makeFront, makeStir, stirRead } from '../../../../../../src/engine/render/volume/nebulae/make';
import { farthest } from '../../../../../../src/engine/render/volume/nebulae/reach';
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

it('joins the readings of the gas with little crease where the map of directions folds', () => {
  const smooth = Float32Array.from({ length: D * D * RADII }, (_, i) => {
    const d = octDirection(i % D, Math.floor(i / D) % D, D), r = LEAST_PC * (FAR_PC / LEAST_PC) ** ((Math.floor(i / D ** 2) + .5) / RADII);
    return 4 + 2.2 * fbm(d[0] * 1.5 + r / 30, d[1] * 1.5, d[2] * 1.5, 7, 3);
  });
  const n = 128, { R } = frontOf({ ...ask, ln: smooth }, n), apart = .06;
  const front = (z: number, turn: number) => {
    const [u, v] = octEncode([Math.cos(turn) * Math.cos(z), Math.sin(turn) * Math.cos(z), Math.sin(z)]), x = Math.min(n - 1.001, Math.max(0, u * n - .5)), y = Math.min(n - 1.001, Math.max(0, v * n - .5));
    const i = Math.floor(x), j = Math.floor(y), at = (a: number, b: number) => Math.log(R[a + n * b]!) * (a > i ? x - i : 1 - x + i) * (b > j ? y - j : 1 - y + j);
    return at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1);
  };
  const bend = (z: number) => Array.from({ length: 720 }, (_, k) => k * Math.PI / 360).reduce((sum, turn) => sum + Math.abs(front(z + apart, turn) - 2 * front(z, turn) + front(z - apart, turn)), 0);
  const beside = [.15, .3, .45, -.15, -.3, -.45];
  expect(bend(0) / (beside.reduce((sum, z) => sum + bend(z), 0) / beside.length)).toBeLessThan(1.8);
});

it.runIf(able)('lets the clouds round the young stars stand dark before the light', () => {
  const at = [0, 0, -.9 * map.meanPc], clouds = { atPc: at, sigmaPc: .15 * map.meanPc, peakCm3: 3e4, giantAtPc: [0, 0, 0], widePc: 1, giantCm3: 0 };
  const rays = [{ eye: [0, 0, -100] as [number, number, number], way: [0, 0, 1] as [number, number, number] }], lit = { groupsW: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [0, 0, 0], [0, 0, 0]] as never, dustToGas: 1, radiusPc: map.meanPc };
  const [bare] = walkRays(drawn({ ...map, clouds: undefined, thinCm3: 0 }, lit), map.texels, rays, 1e-4), [dusty] = walkRays(drawn({ ...map, clouds, thinCm3: 0 }, lit), map.texels, rays, 1e-4);
  expect(dusty!.depth).toBeGreaterThan(bare!.depth + .5);
});

describe.runIf(able)('a region with pillars and eddies', () => {
  const seed = Array.from({ length: 50 }, (_, i) => i).find(key => hasCrafted(key, key, ask.ageMyr))!, stir = makeStir().words;
  const shaped = makeFront({ ...ask, seed, massMsun: 3000 }, 64, stirRead), across = 40;
  const rays = Array.from({ length: across ** 2 }, (_, i) => ({ eye: [3 * ((i % across + .5) / across - .5), 3 * ((Math.floor(i / across) + .5) / across - .5), -1e3] as Vector3, way: [0, 0, 1] as Vector3 }));
  const seen = (nebula: DrawnNebula, texels: Words) => walkRays(nebula, texels, rays, 3 / across / 1e3, { stir });

  it('holds dark pieces whose skins shine, and gives off no more light for them', () => {
    expect(shaped.craftedAt).toBeGreaterThan(0);
    const [, hydrogen] = wholeLight(drawn(shaped), shaped.texels, 60, 1.3 * shaped.widest, undefined, stir), [, plain] = wholeLight(nebula, map.texels, 60, 1.3 * map.widest);
    expect(hydrogen / plain).toBeGreaterThan(.8);
    expect(hydrogen / plain).toBeLessThan(1.25);
    const dusty = { dustToGas: 1, radiusPc: shaped.meanPc }, depth = seen(drawn(shaped, dusty), shaped.texels).map(told => told.depth), bare = seen(drawn({ ...shaped, craftedAt: 0 }, dusty), shaped.texels).map(told => told.depth);
    expect(depth.filter((x, i) => x > bare[i]! + .3).length).toBeGreaterThan(5);
  }, 60000);

  it('is torn into threads by its eddies, as far as they have turned in its age', () => {
    const [still, slow, fast] = [0, .02, 2].map(eddyKmS => seen(drawn({ ...shaped, eddyKmS, craftedAt: 0 }, { radiusPc: shaped.meanPc }), shaped.texels).map(told => told.light[1])) as [number[], number[], number[]];
    const all = still.reduce((sum, x) => sum + x, 0), moved = (light: number[]) => light.reduce((sum, x, i) => sum + Math.abs(x - still[i]!), 0) / all;
    expect(moved(fast)).toBeGreaterThan(.1);
    expect(moved(fast)).toBeGreaterThan(4 * moved(slow));
    expect(Math.abs(fast.reduce((sum, x) => sum + x, 0) / all - 1)).toBeLessThan(.1);
  }, 60000);
});

it.runIf(able)('reads the clouds before the light as fine as a pixel, so that wide steps do not smooth their lanes', () => {
  const fines: number[] = [], clouds = { atPc: [0, 0, 0], sigmaPc: map.meanPc, peakCm3: 300, giantAtPc: [0, 0, 0], widePc: 5 * map.meanPc, giantCm3: 100 };
  const told = (texture: string) => walkRays(drawn({ ...map, clouds, thinCm3: 0 }, { radiusPc: map.meanPc, dustToGas: 1 }), map.texels, [{ eye: [.1, .1, -100], way: [0, 0, 1] }], 1e-5, { gas: `fn neb_gas(p: vec3f, fine: f32, wide: f32) -> vec2f { return vec2f(${texture}); }` })[0]!.depth;
  fines.push(told('1.0'), told('select(0.1, 1.0, fine < 0.02)'));
  expect(fines[1]! / fines[0]!).toBeGreaterThan(.7);
  expect(farthest(drawn({ ...map, clouds }))).toBeCloseTo(5, 5);
});
