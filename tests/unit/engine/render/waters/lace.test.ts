import { succeeded } from '../../../../../src/core/result';
import { openWaterWorld } from '../../../../../src/engine/render/waters/world';
import type { WorldAsk, WorldHost } from '../../../../../src/engine/render/level/open-world';
import { expect, it, vi } from 'vitest';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';
import lace from '../../../../../src/engine/render/waters/foam/lace.wgsl?raw';
import store from '../../../../../src/engine/render/waters/foam/store.wgsl?raw';
import { seaCore, answer } from '../../../../../src/makers/land/sea/core';
import { lacePyramid } from '../../../../../src/makers/land/sea/lace';
import { able, drawNative } from '../../../helpers/native';

it.runIf(able)('CHECK-lace samples the original cover and lumps from the shared volume store', () => {
  const core = seaCore.own();
  const { data } = lacePyramid(core);
  const code = `
@group(0) @binding(0) var<storage,read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> results: array<vec2f>;
${lattice}
${store}
${lace}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2f(3.0, -8.0) + f32(id.x) * vec2f(0.21, 0.13);
  results[id.x] = lace_cover(p, 0.4, 0.05);
}`;
  core.cover(3, -8, 0.21, 0.13, 128, 0.4, 0.05);
  const expected = answer(core);
  const result = drawNative(code, [data, new Float32Array(256)], [128, 1], 2);
  const error = result.reduce((max, x, i) => Math.max(max, Math.abs(x - expected[i]!)), 0);
  console.log('CHECK-lace maximum absolute error', error);
  expect(error).toBeLessThan(0.001);
});

it('reports a broken foam map when the frame gathers faults before drawing', async () => {
  const host = { take: async () => succeeded({}) } as unknown as WorldHost;
  const world = await openWaterWorld(host, vi.fn(), vi.fn());
  const ask = { request: { pictureBands: {}, debug: {} } } as WorldAsk;
  const map = vi.spyOn(seaCore, 'ask').mockImplementation(() => { throw new Error('broken foam'); });
  try {
    world.begin!(ask.request);
    const level = world.levels(ask).waters!;
    const tile = { corners: [{ reading: { wave: { foamShare: 1 } } }] };
    const select = (distanceM: number) => level.flat({ size: { distanceM, radiusM: 1 }, tile } as never,
      { focalPx: 100 } as never, {} as never, 0, 0);
    select(1000);
    expect(map).not.toHaveBeenCalled();
    select(1);
    expect(world.faults).toEqual(['waters: Error: broken foam']);
  } finally {
    map.mockRestore();
  }
});

it.runIf(able)('CHECK-foam retains centimetre detail across camera origins on a planet', () => {
  const { data } = lacePyramid(seaCore.own());
  const code = `
@group(0) @binding(0) var<storage,read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> results: array<vec4f>;
${lattice}
${store}
${lace}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let origin = vec2i(4200000, -4200000);
  let local = vec2f(f32(id.x % 32u) * 0.01, 0.125);
  let foot = select(0.01, 0.35, id.x >= 32u);
  let a = lace_local(origin, local, 0.5, foot);
  let b = lace_local(origin + vec2i(1, -1), local - vec2f(1, -1), 0.5, foot);
  results[id.x] = vec4f(a, abs(a - b));
}`;
  const out = drawNative(code, [data, new Float32Array(256)], [64, 1], 2);
  const difference = Math.max(...out.filter((_, i) => i % 4 >= 2));
  console.log('CHECK-foam maximum absolute error after rebase', difference);
  expect(difference).toBeLessThan(0.001);
  expect(new Set(out.slice(0, 128).filter((_, i) => i % 4 === 1)).size).toBe(32);
});
