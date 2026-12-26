import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { SplatWork, SLOT_HEADER } from '../../src/engine/gpu/splat-work';
import { createFrameContext, cullCountPass, scatterTilesPass, type FrameBindings } from '../../src/engine/gpu/frame-graph';
import slot from '../../src/engine/points/shaders/tile-slot.wgsl?raw';
import { StellarUpload } from '../../src/makers/galaxy/scene/stellar-upload';
import { StellarField } from '../../src/makers/galaxy/scene/stellar-footprint';
import { defaultSessionState } from '../../src/session/renderer-session';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { resolvedStarFracOf } from '../../src/makers/galaxy/scene/populations';

const roots = 8192, pool = 32768, suffix = roots + pool;
function setup(rows: number[], stars = 0) {
  const work = new SplatWork(), obs = new Uint32Array(80);
  const ctx = createFrameContext({ dustVolume: {} } as FrameBindings, () => undefined, () => undefined);
  ctx.activeSlots = suffix + stars;
  const data = new Float32Array(ctx.activeSlots + SLOT_HEADER + rows.length), buffer = { size: data.byteLength } as GPUBuffer, bounds = {} as GPUBuffer;
  let bytes = 0, threads = 0, cleared = 0;
  const queue = { writeBuffer(_: unknown, at: number, src: Float32Array | ArrayBuffer, from: number, n: number) {
    const view = src instanceof ArrayBuffer ? new Float32Array(src, from, n / 4) : src;
    bytes += view.byteLength; data.set(view, at / 4);
  } } as GPUQueue;
  const enc = { clearBuffer(_: unknown, _at: number, size: number) { cleared += size; },
    beginComputePass: () => ({ setBindGroup() {}, setPipeline() {}, end() {}, dispatchWorkgroups(x: number, y = 1) { threads += x*y*64; } }) } as unknown as GPUCommandEncoder;
  work.allocate(ctx.activeSlots);
  work.scene(queue, buffer, bounds, roots, pool, Uint32Array.from(rows));
  function draw(children = 0) {
    threads = 0;
    work.prepare(ctx, enc, queue, buffer, bounds, children, obs, 'bands', true);
    for (const p of [cullCountPass, scatterTilesPass]) if (!p.enabled || p.enabled(ctx)) p.encode(enc, ctx);
    return threads;
  }
  return { ctx, obs, draw, data, cleared: () => cleared, bytes: () => bytes,
    write: (a: Float32Array) => work.upload(queue, buffer, a, 0, a.length) };
}

it('visits gas once for emission, no empty children, and no gas during scatter or a camera turn', () => {
  const a = setup([]);
  expect(a.draw()).toBe(roots);
  expect(a.cleared()).toBe(16*pool);
  const b = a.bytes();
  a.obs[1] = 1;
  expect(a.draw()).toBe(0);
  expect(a.draw()).toBe(0);
  expect(a.bytes()-b).toBe(4*SLOT_HEADER);
  a.obs[71] = 1;
  expect(a.draw()).toBe(roots);
  expect(a.draw(4)).toBe(roots + 64);
  a.draw(0); expect(a.cleared()).toBe(16*(pool+4));
  a.ctx.lodDispatches = [{ passSlot: 0, workgroups: 1 }];
  expect(a.draw(4)).toBe(roots + 64);
});

it('preserves original indices for mixed roots and points after the pool in both shaders', () => {
  const a = setup([5, 57], 3);
  function indices(cull: boolean, start: number) {
    const output = new Uint32Array(6);
    const code = `@group(0) @binding(0) var<storage,read> lod_weights: array<f32>;
      @group(0) @binding(1) var<storage,read_write> result: array<u32>;
      ${slot}
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        result[id.x] = tile_slot(id.x + ${start}u, ${cull});
      }`;
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 6, { 0: [a.data, output] });
    return [...output];
  }
  expect(a.draw()).toBe(roots + 64 + 32*64);
  expect(indices(true,roots-2)).toEqual([roots-2,roots-1,suffix,suffix+1,suffix+2,suffix+3]);
  const points = [5,57,suffix,suffix+1,suffix+2,suffix+3];
  expect(indices(false,0)).toEqual(points);
  expect(a.draw()).toBe(33*64);
  expect(indices(true,0)).toEqual(points);
  expect(a.ctx.activeSlots).toBe(suffix+3);
});

it('uploads only changed weights including two separated edits and reactivation', () => {
  const a = setup([]), w = new Float32Array(suffix);
  w[0] = w[roots-1] = 1;
  a.write(w); expect(a.bytes()).toBe(8);
  a.write(w); expect(a.bytes()).toBe(8);
  w[0] = 0; a.write(w); expect(a.bytes()).toBe(12);
  w[0] = 1; a.write(w); expect(a.bytes()).toBe(16);
  expect(a.data.slice(0,w.length)).toEqual(w);
});

it('uploads the field once per destination and restores CPU weights each time', () => {
  const { camera, params } = defaultSessionState(384, 320, 'spiral'), data = generateProceduralSplats(params);
  Object.assign(camera, { orbitDistance: 20912.27087115975, panGal: [0.95, 0.42, 0], inclDeg: 22, azDeg: 18, paDeg: 0, sensorShortMm: 6.4, framingCrop: 1, focalLength_mm: 1.28e7 });
  const reserved = resolvedStarFracOf(params, data.structureCtx), field = new StellarField(), weights = new Float32Array(65540);
  let bytes = 0;
  const device = { queue: { writeBuffer: (_b: unknown, _o: number, _raw: ArrayBuffer, _from: number, length: number) => { bytes += length; } } } as unknown as GPUDevice;
  const buffer = {} as GPUBuffer, put = (start = 0, target = buffer) => field.upload(device, target, start, weights, data, camera, reserved);
  const n = put(); expect(n).toBeGreaterThan(0);
  weights.fill(0); put(); expect(weights[n-1]).toBe(1); expect(bytes).toBe(n*64);
  put(2); put(2, {} as GPUBuffer); expect(bytes).toBe(n*64*3);
  field.invalidateUpload(); put(); expect(bytes).toBe(n*64*4);
});

it('compares projected records bitwise and rewrites the tail after it was occupied by another list', () => {
  const records = new Float32Array(16*5), u = new Uint32Array(records.buffer);
  const rows = new StellarUpload(), writes: [number, number][] = [];
  const queue = { writeBuffer(_b: unknown, offset: number, _src: unknown, _at: number, bytes: number) { writes.push([offset, bytes]); } } as GPUQueue;
  const dest = {} as GPUBuffer;
  const draw = (count = 5) => rows.write(queue, dest, 2, records, count, true);
  draw(); draw(); expect(writes).toEqual([[128,320]]);
  u[16] = 0x7fc00001; u[63] = 0x80000000;
  draw(); expect(writes.slice(1)).toEqual([[192,64],[320,64]]);
  draw(4); draw(); expect(writes.slice(3)).toEqual([[384,64]]);
});
