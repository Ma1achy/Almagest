import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { CloudColumn } from '../../../../../src/engine/render/volume/clouds/gives';
import { litBrick } from '../../../../../src/engine/render/volume/clouds/samples';
import { valueOf } from '../../../names/value';

const radiusM = 1e6;
const sky: CloudColumn = {
  up: [0, 0, 1], surfaceM: radiusM, topM: 100, cellM: 100, boundariesM: [0, 100],
  sample: (_low, _high, direction) => {
    const dense = direction && direction[0] > 0;
    return { cover: 1, waterKgM3: 0.0003, iceShare: 0, extinctionPerKm: dense ? 45 : 0,
      dustOpticalDepth: 0, rainPerKm: 0, radiusUm: 10, refractiveIndex: 1.333 };
  },
  incident: () => succeeded({ sun: [0, 0, 1], skyNmgy: [0, 0, 0], shadow: 0, angularRadiusRad: 0, directNmgy: [1, 1, 1] }),
};
const brick = (column: CloudColumn) =>
  valueOf(litBrick(column, [-50, -50, radiusM], 100, [0, 0, radiusM + 200], visibleBands, 0));

it('averages the transmitted beams of a half-clear cell and keeps its lit edge', () => {
  const cloud = brick(sky);
  expect(cloud.layers.length).toBeGreaterThan(0);
  expect(Math.exp(-cloud.density[3]! * 100)).toBeCloseTo((1 + Math.exp(-4.5)) / 2, 6);
  expect(cloud.density[0]).toBeGreaterThan(0);
  expect(cloud.groundPass).toBeLessThan(1);
  expect(cloud.groundPass).toBeGreaterThan(0.5);
});

it('casts a local shadow across part of a lower cloud in one brick', () => {
  const layers = brick({ ...sky, cellM: 50, boundariesM: [0, 50, 100],
    incident: () => succeeded({ sun: [0, 0, 1], skyNmgy: [1, 1, 1], shadow: 1, angularRadiusRad: 0, directNmgy: [0, 0, 0] }),
    sample: (lo, hi, direction) => sky.sample(lo, hi, lo < 50 ? [1, 0, 0] : direction) });
  const source = (i: number) => layers.density[i * 4]! / layers.density[i * 4 + 3]!;
  expect(source(0)).toBeGreaterThan(source(1));
  expect(layers.density.every(Number.isFinite)).toBe(true);
});

it('interpolates fractional positions in all three axes of the packed shader', async () => {
  const { WgslExec, WgslParser } = await import('wgsl_reflect/wgsl_reflect.module.js');
  const { cloudCode } = await import('../../../../../src/engine/render/volume/clouds/picture.gpu');
  const code = cloudCode() + `
@group(0) @binding(8) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn readVoxel() {
  var brick: Brick;
  brick.axis = 2.0;
  brick.side = 2.0;
  var layer: Layer;
  layer.levels = 2.0;
  layer.topM = 100.0;
  output[0] = cloudAt(brick, layer, vec3f(0.375, 0.625, 0.0), 50.0);
}`;
  const grid = new Float32Array(32);
  for (let i = 0; i < 8; i++) grid.set([i & 1, i >> 1 & 1, i >> 2, 1], 4 * i);
  const colour = new Float32Array(4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('readVoxel', 1, { 0: { 7: grid, 8: colour } });
  expect([...colour]).toEqual([0.25, 0.75, 0.5, 1]);
});

it('keeps valley fog out of rising ground and passes on a missing bed', () => {
  const fog = { ...sky, cellM: 50, sample: () => sky.sample(0, 100, [1, 0, 0]) };
  const cut = brick({ ...fog, floorM: ({ direction }) => succeeded(direction[0] > 0 ? 100 : 0) });
  expect(cut.density[3]).toBeGreaterThan(0);
  expect(cut.density[7]).toBe(0);
  const missing = { ok: false, error: { kind: 'part-not-in-yet', what: 'bed' } } as const;
  expect(litBrick({ ...fog, floorM: () => missing }, [-50, -50, radiusM], 100,
    [0, 0, radiusM + 200], visibleBands, 0)).toEqual(missing);
});

it('resolves the requested grid and preserves mean transmission when halving it', () => {
  const sample = (limit: number) => valueOf(litBrick({ ...sky, cellM: 1 },
    [-50, -50, radiusM], 100, [0, 0, radiusM + 200], visibleBands, 0, limit));
  const one = sample(1), two = sample(2);
  expect(two.side).toBe(2);
  expect(one.side).toBe(1);
  const keep = (i: number) => Math.exp(-50 * (two.density[4 * i + 3]! + two.density[4 * (4 + i) + 3]!));
  expect(Math.exp(-100 * one.density[3]!)).toBeCloseTo((keep(0) + keep(1) + keep(2) + keep(3)) / 4, 6);
});

it('refuses a fractional grid before sampling', () => {
  expect(litBrick(sky, [-50, -50, radiusM], 100, [0, 0, radiusM + 200], visibleBands, 0, 1.5))
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('blends unequal neighbouring slices across their shared diagnostic boundary', async () => {
  const { WgslExec, WgslParser } = await import('wgsl_reflect/wgsl_reflect.module.js');
  const { cloudCode } = await import('../../../../../src/engine/render/volume/clouds/picture.gpu');
  const cloud = brick({ ...sky, boundariesM: [0, 25, 100] });
  const code = cloudCode() + `
@group(0) @binding(8) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn boundary(@builtin(global_invocation_id) id: vec3u) {
  var brick: Brick;
  brick.axis = 2.0;
  brick.side = 1.0;
  output[id.x] = cloudAt(brick, layers[id.x], vec3f(0.5), 25.0);
}`;
  const grid = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1]);
  const colour = new Float32Array(8);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('boundary', 2,
    { 0: { 6: new Float32Array(cloud.layers), 7: grid, 8: colour } });
  expect([...colour]).toEqual([0.75, 0.25, 0, 1, 0.75, 0.25, 0, 1]);
});

it('keeps a fog bank below a clear ridge and opens the weather once per horizontal footprint', () => {
  let sampled = 0;
  const clear = { ...sky, topM: 0, boundariesM: [0], empty: () => true, sample: () => sky.sample(0, 0) };
  const fog = { ...sky, surfaceM: radiusM - 25, topM: 25, boundariesM: [0, 25],
    sample: () => sky.sample(0, 25, [1, 0, 0]) };
  const ridge: CloudColumn = { ...clear, cellM: 50, varying: true, nearby: ({ direction }) => {
    sampled++;
    return succeeded(direction[0] > 0 ? clear : fog);
  } };
  const answer = litBrick(ridge, [-50, -50, radiusM - 50], 100, [0, 0, radiusM + 200], visibleBands, 0, 2);
  const cloud = valueOf(answer);
  expect(sampled).toBe(16);
  expect(cloud.surfaceM).toBe(radiusM - 25);
  expect(cloud.layers.slice(0, 2)).toEqual([0, 25]);
  expect(cloud.density[3]).toBeGreaterThan(0);
  expect(cloud.density[7]).toBe(0);
  const missing = { ok: false, error: { kind: 'part-not-in-yet', what: 'valley weather' } } as const;
  expect(litBrick({ ...ridge, nearby: () => missing }, [-50, -50, radiusM - 50], 100,
    [0, 0, radiusM + 200], visibleBands, 0, 2)).toEqual(missing);
});
