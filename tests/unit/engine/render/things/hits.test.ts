import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { validateWgsl } from '../../../helpers/native/validate';
import { clearHitsCode } from '../../../../../src/engine/render/clear/shader-code';
import { thingHitsCode, thingLooksCode } from '../../../../../src/engine/render/things/hits/pass.gpu';
import { createSurfaceHitGrid, writeSurfaceHit, type SurfaceHitSample } from '../../../../../src/engine/render/picture/contract';
import { shaders } from './codes';

it('validates each standing form, shadow, light hit and resolve shader', async () => {
  const codes = await shaders();
  validateWgsl('clear-hits', clearHitsCode());
  for (const [name, code] of Object.entries(codes)) {
    expect.soft(() => validateWgsl(name, code)).not.toThrow();
    if (code.includes('fn thingVertex')) {
      expect(code).toContain('@fragment fn thingHit');
      expect(code).toContain('@vertex fn shadeVertex');
      expect(code).toContain('let s = thingLight(c, false)');
    }
  }
}, 120000);

// source: 4c2795948 cut the end of merge.wgsl off, and no ground, water or thing was laid for the light on any page
it.each([['whole', thingHitsCode], ['look', thingLooksCode]])('has the program that lays the solids for the light: %s', (_, code) => {
  expect(code).toMatch(/@compute @workgroup_size\(8, 8\)\s*fn joinThingHits\(/);
  expect(code.match(/@group\(0\) @binding\(\d\)/g)).toHaveLength(4);
});

it.runIf(able)('keeps nearer matter, converts unexposed light to watts and writes the picture grid layout', () => {
  const code = thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> cells: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let shape = vec4u(pack2x16snorm(vec2f(0.0, 1.0)), (pack2x16snorm(vec2f(0.0, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, 1.0)) & 0xffff0000u), 0u, bitcast<u32>(5.0));
  let light = vec4u(bitcast<vec3u>(vec3f(32, 8, 2)), 73u);
  cells[id.x] = nearerThing(cells[id.x], shape, light, vec3f(0.25, 0.5, 1));
}`;
  const grid = createSurfaceHitGrid(3, 1);
  const hit: SurfaceHitSample = { distanceM: 3, emittedWm2Sr: [1, 1, 1], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] };
  writeSurfaceHit(grid, 0, 0, hit);
  writeSurfaceHit(grid, 1, 0, { ...hit, distanceM: 8 });
  const actual = runNative(code, [grid.data], 3);
  for (const x of [1, 2]) writeSurfaceHit(grid, x, 0, { ...hit, distanceM: 5, emitterId: 73, normal: [0, 1, 0],
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [8, 4, 2] });
  expect(actual).toEqual(grid.data);
});

it.runIf(able)('gives a part thinner than a pixel its covered share of the light, over what lies behind it', () => {
  const run = (share: number, cells: Float32Array) => runNative(thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> cells: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  cells[id.x] = nearerThing(cells[id.x], vec4u(pack2x16snorm(vec2f(0.0, 1.0)), (pack2x16snorm(vec2f(0.0, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, ${share})) & 0xffff0000u), 0u, bitcast<u32>(5.0)), vec4u(bitcast<vec3u>(vec3f(10, 20, 40)), 73u), vec3f(1));
}`, [cells], 2);
  const grid = () => {
    const made = createSurfaceHitGrid(2, 1);
    writeSurfaceHit(made, 0, 0, { distanceM: 8, emittedWm2Sr: [1, 1, 1], reflectedWm2Sr: [3, 3, 3], transmission: [0, 0, 0] });
    return made.data;
  };
  for (const share of [0.25, 0.75]) {
    const got = run(share, grid()), light = (at: number) => [0, 1, 2].map(c => got[at + 8 + c]! + got[at + 12 + c]!);
    [10, 20, 40].forEach((own, c) => {
      // source: draw.wgsl thing_shape, a share is told in steps of a 65535th
      expect(Math.abs(light(0)[c]! - (share * own + (1 - share) * 4))).toBeLessThan(own / 65535);
      expect(Math.abs(light(20)[c]! - share * own)).toBeLessThan(own / 65535);
      expect(Math.abs(got[20 + 16 + c]! - (1 - share))).toBeLessThan(1 / 65535);
    });
    expect(got[0]).toBe(share < 0.5 ? 8 : 5);
    expect(got[20 + 5]).toBeCloseTo(1, 6);
  }
});

it('preserves earlier writers only after a host actually contributes hits', async () => {
  const { Hosts } = await import('../../../../../src/engine/render/frame/hosts');
  const hosts = new Hosts<object>(), kept: boolean[] = [];
  for (const name of ['surface', 'water', 'solid'] as const) hosts.add({
    name, needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {},
    encodeSurfaceHits(_, { target }, preserve) {
      kept.push(preserve!);
      if (name === 'water') target.markWritten();
      return { ok: true, value: undefined };
    },
  });
  hosts.prepareForLight({});
  const sent = hosts.encodeSurfaceHits({}, { encoder: {} as GPUCommandEncoder,
    target: { width: 1, height: 1, buffer: {} as GPUBuffer, strideFloats: 20, markWritten() {} } });
  expect(sent.ok).toBe(true);
  expect(kept).toEqual([false, false, true]);
});

it.runIf(able)('writes how far a thing has come since the last picture, and says so only of one that moves', () => {
  const code = thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> cells: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let motion = select(vec2f(0.0), vec2f(1.5, -0.25), id.x == 1u);
  cells[id.x] = nearerThing(cells[id.x], vec4u(pack2x16snorm(vec2f(0.0, 1.0)), (pack2x16snorm(vec2f(0.0, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, 1.0)) & 0xffff0000u), pack2x16float(motion), bitcast<u32>(5.0)), vec4u(0u), vec3f(1));
}`;
  const grid = runNative(code, [createSurfaceHitGrid(2, 1).data], 2), flags = new Uint32Array(grid.buffer, grid.byteOffset);
  expect([...grid.slice(0, 3)]).toEqual([5, 0, 0]);
  expect([...grid.slice(20, 23)]).toEqual([5, 1.5, -.25]);
  expect([flags[7]! & 1, flags[27]! & 1]).toEqual([0, 1]);
});
