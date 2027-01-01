import { expect, it } from 'vitest';
import { drawNative, able, runNative } from '../../../helpers/native';
import { createSurfaceHitGrid, writeSurfaceHit, type SurfaceHitSample } from '../../../../../src/engine/render/picture/contract';
import { HISTORY_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import gather from '../../../../../src/engine/render/light/within/gather.wgsl?raw';
import response from '../../../../../src/engine/render/light/within/response.wgsl?raw';
import { withinHitCode, type WithinHit } from '../../../../../src/engine/render/light/within/hit';
import type { Vector3 } from '../../../../../src/core/math/vec';

const width = 33;
const middle = width >> 1;
const origin = 4 * (middle * width + middle);
const dark: Vector3 = [0, 0, 0];
const white: Vector3 = [1, 1, 1];

function surface(radiance: Vector3, patch: Partial<WithinHit> = {}): SurfaceHitSample {
  return {
    distanceM: 1, normal: [0, 0, 1], emitterId: 42, reflectedWm2Sr: radiance,
    emittedWm2Sr: dark, transmission: dark,
    within: { side: 'front', diffuseWm2Sr: radiance, radiusPx: [2, 0.75, 0.01], pixelM: 0.001, thicknessM: 0.004, ...patch },
  };
}

const shader = `
@group(0) @binding(0) var<storage, read> surface_grid: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> output: array<vec4f>;
${gather}
@compute @workgroup_size(1)
fn sample_hit(@builtin(global_invocation_id) id: vec3u) {
  let idx = id.y * ${width}u + id.x;
  let value = within_gather(id.xy, vec2u(${width}u), 5u * idx, bitcast<u32>(surface_grid[5u * idx + 1u].w));
  output[idx] = vec4f(value.radiance, f32(value.taps));
}`;

function read(centre: SurfaceHitSample, neighbour = centre, source = shader) {
  const grid = createSurfaceHitGrid(width, width);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    writeSurfaceHit(grid, x, y, x === middle && y === middle ? centre : neighbour);
  }
  const result = drawNative(source, [grid.data, new Float32Array(width * width * 4)], [width, width], 2);
  return [...result.slice(origin, origin + 4)];
}

it('guards identity, energy and the hit stride', () => {
  const grid = createSurfaceHitGrid(1, 1);
  expect(() => writeSurfaceHit(grid, 0, 0, { ...surface(dark), emitterId: 0 })).toThrow(/surface ID/);
  expect(() => writeSurfaceHit(grid, 0, 0, surface(dark, { diffuseWm2Sr: white }))).toThrow(/diffuse/);
  expect(() => writeSurfaceHit({ ...grid, strideFloats: 16 }, 0, 0, surface(dark))).toThrow(/20-word/);
  writeSurfaceHit(grid, 0, 0, surface(white));
  writeSurfaceHit(grid, 0, 0, { ...surface(white), within: undefined });
  expect([grid.data[11], grid.data[15], grid.data[19]]).toEqual(dark);
});

it.runIf(able)('gathers each band at its own radius and leaves a sharp highlight alone', () => {
  const lamp = surface(white);
  const result = read(surface(dark), lamp);
  expect(result[0]).toBeGreaterThan(result[1]!);
  expect(result[1]).toBeGreaterThan(0);
  expect(result[2]).toBe(0);
  expect(result[3]).toBeLessThanOrEqual(192);
  expect(read(surface(white, { diffuseWm2Sr: dark }), surface(dark)).slice(0, 3)).toEqual(white);
  expect(read(surface(white, { view: 'off' }), surface(dark))).toEqual([1, 1, 1, 0]);
  expect(read(surface(white, { view: 'diffuse', diffuseWm2Sr: dark }), surface(dark)).slice(0, 3)).toEqual(dark);
  expect(read(surface(white, { view: 'side', side: 'rear' }))).toEqual([0, 0, 1, 0]);
  expect(read(surface(white, { view: 'thickness' }))[1]).toBeCloseTo(0.004, 7);
  expect(read(surface(white, { view: 'radius' }))[1]).toBeCloseTo(0.75, 3);
});

it.runIf(able)('rejects other objects, occluders, opposite faces and creases, including a planted identity fault', () => {
  const bright = surface(white);
  const other = { ...bright, emitterId: 43 };
  for (const neighbour of [other, { ...bright, distanceM: 1.1 }, surface(white, { side: 'rear' }),
    { ...bright, normal: [1, 0, 0] as Vector3 }]) {
    expect(read(surface(dark), neighbour).slice(0, 3)).toEqual(dark);
  }
  const fault = shader.replace('bitcast<u32>(neighbour.w) != bitcast<u32>(centre.w)', 'false');
  expect(read(surface(dark), other, fault)[0]).toBeGreaterThan(0);
});

it.runIf(able)('preserves a uniform field from 1 cm to 100 m and spends no taps below resolution', () => {
  for (const distanceM of [0.01, 0.1, 1, 10, 100]) {
    const pixelM = distanceM / 1000;
    const radiusPx: Vector3 = [0.002 / pixelM, 0.001 / pixelM, 0.0005 / pixelM];
    const sample = { ...surface(white, { pixelM, radiusPx }), distanceM };
    const values = read(sample);
    expect(values.slice(0, 3)).toEqual(white);
    expect(values[3]).toBeLessThanOrEqual(192);
    if (distanceM === 100) expect(values[3]).toBe(0);
  }
});

it.runIf(able)('resolves sparse scattering samples only across a continuous object and side', () => {
  const grid = createSurfaceHitGrid(2, 1);
  const sparse = new Float32Array(24);
  sparse.set([1, 1, 1, 1]);
  new Uint32Array(sparse.buffer)[11] = 2;
  writeSurfaceHit(grid, 0, 0, surface(white));
  function resolve(right: SurfaceHitSample) {
    writeSurfaceHit(grid, 1, 0, right);
    return drawNative(resolveCode(), [new Uint32Array([2, 1, 2, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), sparse, grid.data, new Float32Array(2 * HISTORY_PIXEL_BYTES / 4), new Float32Array(24), new Uint32Array(3), new Uint32Array(3)], [2, 1], 2, 4)[12];
  }
  expect(resolve(surface(dark))).toBeCloseTo(1);
  expect(resolve({ ...surface(dark), emitterId: 99 })).toBe(0);
  expect(resolve(surface(dark, { side: 'rear' }))).toBe(0);
});

it.runIf(able)('writes compatible device hits from local and diffuse flux without broadening the specular part', () => {
  const shader = `${response}
    ${withinHitCode()}
    @group(0) @binding(0) var<storage, read> inputs: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> output: array<vec4u>;
    @compute @workgroup_size(1)
    fn encode(@builtin(global_invocation_id) id: vec3u) {
      let sizes = inputs[id.x];
      let light = WithinLight(vec3f(0.0, 0.25, 0.0), vec3f(1, 0.25, 0), sizes.xyz, vec3f(0.0), vec3f(0.0));
      let hit = within_hit(light, vec3f(0.0, 0.5, 0.0), sizes.w, 0.004, true, 2u);
      output[id.x] = vec4u(hit.flags, hit.redGreen, hit.bluePitch, bitcast<u32>(hit.thicknessM));
    }`;
  const distances = [0.01, 0.1, 1, 10, 100];
  const input = new Float32Array(distances.flatMap(m => [2 / m, 1 / m, 0.5 / m, m / 1000]));
  const words = new Uint32Array(runNative(shader, [input, new Float32Array(input.length)], distances.length).buffer);
  for (const [i, distance] of distances.entries()) {
    const radiusPx: Vector3 = [2 / distance, 1 / distance, 0.5 / distance];
    const hit = surface([1, 1, 0], { radiusPx, pixelM: distance / 1000, side: 'rear', view: 'radius', diffuseWm2Sr: [1, 0.25, 0] });
    const grid = createSurfaceHitGrid(1, 1);
    writeSurfaceHit(grid, 0, 0, hit);
    const packed = new Uint32Array(grid.data.buffer);
    expect([...words.slice(4 * i, 4 * i + 4)]).toEqual([packed[7]! & ~2, packed[11], packed[15], packed[19]]);
    const decoded = read(hit);
    for (let c = 0; c < 3; c++) expect(Math.abs(decoded[c]! / radiusPx[c]! - 1)).toBeLessThan(1 / 128);
  }
});

it.runIf(able)('reproduces the fitted radial moment on an irradiance ramp in every band', () => {
  const half = 108;
  const size = 2 * half + 1;
  const grid = createSurfaceHitGrid(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x - half, y - half);
    writeSurfaceHit(grid, x, y, surface([r, r, r], { radiusPx: [10, 9, 8] }));
  }
  const probe = `
    @group(0) @binding(0) var<storage, read> surface_grid: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> output: array<vec4f>;
    ${gather}
    @compute @workgroup_size(1)
    fn measure(@builtin(global_invocation_id) id: vec3u) {
      let base = ${5 * half * (size + 1)}u;
      let value = within_gather(vec2u(${half}u), vec2u(${size}u), base, bitcast<u32>(surface_grid[base + 1u].w));
      output[id.x] = vec4f(value.radiance, f32(value.taps));
    }`;
  const reading = runNative(probe, [grid.data, new Float32Array(4)], 1);
  expect(reading[3]).toBeLessThanOrEqual(192);
  // source: Christensen & Burley (2015), mean radius of the normalised diffusion profile.
  for (const [band, mean] of [25, 22.5, 20].entries()) expect(Math.abs(reading[band]! / mean - 1)).toBeLessThan(0.005);
});
