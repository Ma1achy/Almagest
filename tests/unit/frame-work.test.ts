import { expect, it } from 'vitest';
import { reuseBetween } from '../../src/app/measure/reuse';
import { createFrameContext, displayGraph, type FrameBindings } from '../../src/engine/gpu/frame-graph';
import { DustVolume, DV_ACC_DELAY } from '../../src/engine/volume/dust-volume';
import { FrameRetention, type FrameInputs } from '../../src/engine/gpu/frame-retention';
import { StellarUpload } from '../../src/makers/galaxy/scene/stellar-upload';
import { PointWork } from '../../src/engine/gpu/point-work';
import { UniformWrites } from '../../src/engine/gpu/uniform-writes';
import { updateMeter } from '../../src/engine/gpu/exposure-progress';
import { LookPass } from '../../src/engine/gpu/look';
import { LOOKS, lookLevels } from '../../src/engine/camera/graph/looks';
import { POINT_BYTES, SOURCE_FLOATS } from '../../src/makers/galaxy/types';
import { STELLAR_PATTERN_FLOATS } from '../../src/engine/volume/stellar-volume';
import { VOLUMETRIC_UNIFORM_FLOATS } from '../../src/engine/volume/volumetric-lighting';
import bright from '../../src/engine/camera/shaders/telescope-bright.wgsl?raw';
import './made-up-gpu';

const size = 256, fieldCount = 8192, stars = 1024, slots = fieldCount + stars;
function frame() {
  const passes: string[] = [];
  let threads = 0, draws = 0, bytes = 0, pipe = '';
  const lengths: Record<string, number> = { clear: 256, prefix: 256, pinholeMeter: 128, histogram: 256 };
  const pass = {
    setPipeline(p: string) { pipe = p; }, setBindGroup() {}, end() {},
    dispatchWorkgroups(x: number, y = 1, z = 1) { passes.push(pipe); threads += (lengths[pipe] ?? 64)*x*y*z; },
    dispatchWorkgroupsIndirect() { passes.push(pipe); }, draw() { draws++; },
  };
  const enc = { beginComputePass: () => pass, beginRenderPass: () => pass, clearBuffer() {} } as unknown as GPUCommandEncoder;
  const queue = { writeBuffer(_: unknown, _at: number, v: ArrayBufferView, _start?: number, n?: number) { bytes += n ?? v.byteLength; } } as GPUQueue;
  const device = {
    queue, createBuffer: () => ({}), createSampler() {}, createBindGroup() {},
    createTexture: ({size, mipLevelCount}: {size: number[]; mipLevelCount: number}) =>
      ({ width: size[0], height: size[1], mipLevelCount, createView() {} }),
    createShaderModule() {}, createComputePipeline: ({compute}: GPUComputePipelineDescriptor) =>
      ({ getBindGroupLayout() {}, toString: () => compute.entryPoint }),
  } as unknown as GPUDevice;
  const look = new LookPass(device, () => '');
  look.prepare(LOOKS.gallery, size, size);
  look.write(LOOKS.gallery, size, 1);
  const empty = {} as GPUBuffer;
  look.bind(empty, empty, empty);
  const flags = { deposited: false, marched: false };
  const vt = { version: 'scene', rowVersion: 1, settled: true };
  const body = { scene: null as null | {time: bigint}, frame: {balls: new Float32Array(4)}, land: { ready: true, version: 1 }, encode() { passes.push('body'); } };
  const items = { layer: {}, on: false, ready: true, shades: false, encode() { passes.push('items'); }, encodeSun() { passes.push('sun'); } };
  const bindings = {
    dustVolume: { vt, flows: {version: 1}, farSky: {}, encode: () => flags, encodeFront() { passes.push('front'); } },
    body, items, look, rasterBg: [{}], clearTilesPipe: 'clear', cullCountPipe: 'cull', prefixTilesPipe: 'prefix',
    scatterTilesPipe: 'scatter', shortSortPipe: 'short', sortTilesPipe: 'long', rasterTilesPipe: 'raster',
    spillPipe: 'spill', fieldTestsPipe: 'tests', fieldKnotsPipe: 'knots', skyCellsPipe: 'sky', sceneTilesPipe: 'scene',
    autoExpHistPipe: 'histogram', autoExpAdaptPipe: 'adapt',
  } as unknown as FrameBindings;
  const ctx = createFrameContext(bindings, () => undefined, () => undefined);
  Object.assign(ctx, { width: size, height: size, tilesX: size/16, tilesY: size/16, numTiles: (size/16)**2,
    tileField: true, runAutoExposure: true, displayTarget: () => ({}), activeSlots: slots, fieldCount,
    telescope: { metered: false, encode() { this.metered = true; pass.setPipeline('pinholeMeter'); pass.dispatchWorkgroups(size/16, size/8); } },
  });
  const volume = new Float32Array(VOLUMETRIC_UNIFORM_FLOATS);
  const keys: FrameInputs = {
    meter: new Float32Array(72), obs: 1, march: 1, optics: 1, sky: 1, volume, clips: 1, points: 1, fieldStars: 1, membersAt: 1, near: '', lut: 'r', lines: '', bend: null,
    field: '', cone: '', mean: '', placed: true, edits: 1, index: 1, view: [{ width: size }],
  };
  const retained = new FrameRetention(), work = new PointWork(), uniforms = new UniformWrites();
  const buffer = {size: (slots)*4} as GPUBuffer;
  work.allocate(slots);
  const field = new StellarUpload(), records = new Float32Array(stars * SOURCE_FLOATS);
  const weights = new Float32Array(slots).fill(1, slots-stars);
  const rows = [80,64,72,36,28+STELLAR_PATTERN_FLOATS,12]
    .map(n => ({ dest: {} as GPUBuffer, data: new Uint32Array(n) }));
  const reset = () => { passes.length = 0; threads = bytes = draws = 0; };
  const count = () => ({ dispatches: passes.length, threads, bytes, draws });
  function draw(refine = true, original = false) {
    reset();
    rows[0]!.data[0] = keys.obs;
    if (original) {
      queue.writeBuffer(empty, 0, volume);
      for (const {dest, data} of [...rows, rows.at(-1)!]) queue.writeBuffer(dest, 0, data);
      queue.writeBuffer(rows[0]!.dest, 75*4, rows[0]!.data.subarray(75,76));
      queue.writeBuffer(buffer, 0, weights.subarray(slots-stars));
      queue.writeBuffer(empty, 0, new Uint8Array(stars * POINT_BYTES));
      displayGraph.execute(enc, ctx);
    } else {
      for (const {dest, data} of rows) uniforms.write(queue, dest, 0, data);
      field.write(queue, empty, 0, records, stars, !refine);
      work.upload(queue, buffer, weights, slots-stars, slots);
      retained.prepare(ctx, keys, refine, true);
      retained.execute(enc, ctx, () => true);
    }
    return count();
  }
  return { ctx, retained, flags, vt, body, items, keys, passes, look, enc, draw, reset, count };
}

it('counts a turn, two waiting frames and a new sample on the same 256 square detector', () => {
  const a = frame(), b = frame();
  a.flags.marched = b.flags.marched = true;
  b.draw(false); b.keys.obs++; b.draw(false);
  b.keys.obs++;
  const before = a.draw(false, true), moving = b.draw(false);
  a.flags.marched = b.flags.marched = false;
  const dust = b.ctx.b.dustVolume, encode = dust.encode;
  const live = Object.assign(dust as object, {
    encode: DustVolume.prototype.encode, stillFrames: 0, accFrames: 1, enabled: true, regionPipe: {},
    depositKey: () => 'd', lastDeposit: 'd', marchKey: () => 'm', lastMarch: 'm',
    prepare: () => false, fromSky: () => false,
  });
  const still = b.draw();
  expect(a.draw(true, true)).toEqual(before);
  expect(b.draw()).toEqual(still);
  expect(live.stillFrames).toBe(DV_ACC_DELAY-1);
  dust.encode = encode;
  expect(still).toEqual({ dispatches: 0, threads: 0, bytes: 0, draws: 0 });
  a.flags.marched = b.flags.marched = true;
  const settling = b.draw();
  expect(a.draw(true, true)).toEqual(before);
  expect(b.passes.slice(0, 5)).toEqual(['raster', 'spill', 'scene', 'pinholeMeter', 'adapt']);
  expect({before, moving, settling}).toEqual({
    before: {dispatches: 27, threads: 324224, bytes: 68148, draws: 1},
    moving: {dispatches: 27, threads: 324224, bytes: 320, draws: 1},
    settling: {dispatches: 18, threads: 240512, bytes: 0, draws: 1},
  });
});

it('invalidates clear/count/prefix/scatter/sort on any source, layout or binding change', () => {
  const a = frame();
  const list = ['clear','cull','prefix','scatter','short','long'];
  const changes = {
    obsCameraTilesCountsSeedMode: {obs: 2}, optics: {optics: 2}, pointAndClusterUploads: {points: 2},
    fieldStars: {fieldStars: 2}, near: {near: 'other'}, nearList: {nearList: new Float32Array(4)},
    dynamicEnd: {membersAt: 3}, lut: {lut: 'g'}, lines: {lines: 'lines'}, bentStars: {bend: new Float32Array(4)},
  };
  a.draw();
  for (const change of Object.values(changes)) {
    a.draw(); expect(a.passes).toEqual([]);
    Object.assign(a.keys, change); a.draw();
    expect(a.passes).toEqual(expect.arrayContaining(list));
  }
  for (const group of ['clearBg','cullBg','prefixBg','scatterBg','shortSortBg','sortBg'] as const) {
    a.ctx.b[group] = {} as GPUBindGroup;
    a.draw(); expect(a.passes).toEqual(expect.arrayContaining(list));
  }
  const before = a.retained.inspect(a.ctx);
  a.ctx.fieldCount--;
  a.draw(); expect(a.passes).toEqual(expect.arrayContaining(list));
  expect(reuseBetween(before, a.retained.inspect(a.ctx)).parts[0]!.reasons).toEqual(['field count']);
  expect(a.draw()).toEqual({ dispatches: 0, threads: 0, bytes: 0, draws: 0 });
  a.ctx.b.dustVolume.flows.version++;
  a.draw(); expect(a.passes).toContain('cull');
  a.retained.reset(a.ctx); a.draw(); expect(a.passes).toContain('cull');
});

it('invalidates tests, knots and cells on camera, sky uniforms, field table rows, noise or output binding', () => {
  const a = frame();
  a.draw();
  for (const k of ['obs','sky','field','cone','mean'] as const) {
    a.draw(); expect(a.passes).toEqual([]);
    Object.assign(a.keys, { [k]: k }); a.draw();
    expect(a.passes).toEqual(expect.arrayContaining(['tests','knots','sky']));
  }
  for (const k of ['fieldTestsBg','fieldKnotsBg','skyCellsBg'] as const) {
    a.ctx.b[k] = {} as GPUBindGroup; a.draw();
    expect(a.passes).toContain('sky');
  }
  a.ctx.tileField = false; a.draw();
  expect(a.passes).toContain('tests'); expect(a.passes).not.toContain('sky');
});

it('keeps body, sun view and items only with the same scene, clock, camera, flight scale, bands, lamps, shadows, land and placements', () => {
  const a = frame();
  a.body.scene = {time: 1n}; a.items.on = true;
  a.draw(); a.flags.marched = true;
  const view = { camera: 0, scale: 0, bands: 0, lamps: 0, area: 0, near: 0 };
  a.keys.view = [view]; a.draw();
  for (const change of [
    ...Object.keys(view).map(k => () => view[k as keyof typeof view]++),
    () => { a.body.scene = {time: 1n}; }, () => a.body.scene!.time++, () => a.body.land.version++,
    () => a.keys.edits++, () => a.keys.index++, () => { a.body.frame.balls[0] = 2; }, () => { a.ctx.b.body.hazeShadows = true; },
    () => { a.items.layer = {light: {}}; }, () => { a.items.shades = true; },
  ]) {
    a.draw(); expect(a.passes).not.toContain('body'); expect(a.passes).not.toContain('items');
    change(); a.draw(); expect(a.passes).toEqual(expect.arrayContaining(['body','items']));
  }
  expect(a.passes).toContain('sun');
  a.items.shades = false;
  a.items.ready = false; a.draw(); a.draw(); expect(a.passes).toContain('items');
  a.items.ready = true; a.keys.placed = false; a.draw(); expect(a.passes).toContain('items');
});

it('refreshes front rays on body, clip, turbulence, volume, table, brick or emission changes even if only dust changed during encode', () => {
  const a = frame(); a.body.scene = {time: 1n}; a.draw();
  for (const change of [() => { a.keys.volume![0] = 1; }, () => a.keys.march++, () => a.keys.clips++, () => a.vt.rowVersion++, () => a.keys.points++,
    () => { a.vt.version = 'new'; }, () => { a.ctx.b.rasterBg = []; }, () => { a.flags.deposited = true; }]) {
    a.draw(); expect(a.passes).not.toContain('front');
    change(); a.draw(); expect(a.passes).toContain('front');
  }
  a.flags.deposited = false;
  a.ctx.b.dustVolume.encode = () => { a.vt.version = 'filled'; return a.flags; };
  a.draw(); expect(a.passes).toContain('front');
});

it('compares the compiled volume by value before holding a frame, even when its storage is reused', () => {
  const a = frame();
  a.draw();
  a.keys.volume = a.keys.volume!.slice();
  expect(a.draw().draws).toBe(0);
  a.keys.volume[2] = 1;
  expect(a.draw().draws).toBe(1);
  expect(a.draw().draws).toBe(0);
  a.keys.volume = null;
  expect(a.draw().draws).toBe(1);
  expect(a.draw().draws).toBe(0);
});

it('redraws on a new telescope, look, target or active history and never reuses a held or offscreen frame', () => {
  const a = frame(); a.draw();
  a.keys.meter[4] = .02;
  for (const change of [() => { a.keys.meter[3] = 1; }, () => a.look.version++, () => { a.ctx.b.skyDisplayBg = {} as GPUBindGroup; },
    () => Object.assign(a.ctx.telescope!, {planKey: 'lens'}), () => { a.vt.settled = false; }]) {
    expect(a.draw().draws).toBe(0); change(); expect(a.draw().draws).toBe(1);
  }
  a.retained.reset(a.ctx); expect(a.draw().draws).toBe(1);
});

it('skips the meter and look at the target, but changes in metering pattern re-read the image', () => {
  const a = frame();
  a.reset();
  updateMeter(a.enc, a.ctx, false, false);
  expect(a.count()).toEqual({dispatches: 14, threads: 43904, bytes: 0, draws: 0});
  a.reset();
  updateMeter(a.enc, a.ctx, false, true);
  expect(a.count().dispatches).toBe(0);
  updateMeter(a.enc, a.ctx, true, true);
  expect(a.count().dispatches).toBe(2 + 2*lookLevels(size)-1);
  a.reset();
  a.look.write({...LOOKS.gallery, glare: 0, detail: 0}, size, 1);
  updateMeter(a.enc, a.ctx, false, false);
  expect(a.passes).toEqual(['adapt']);
  a.look.write({...LOOKS.gallery, glare: 0, detail: 0}, size, 1, undefined, undefined, {share: 1, zone: 0});
  expect(a.look.active).toBe(true);
});

it('keeps the order of point additions and restores the exact squared radius before another bright extraction', () => {
  const add = (a: number, b: number) => Math.fround(a+b);
  const big = 2**24;
  expect(add(add(big, 1), 1)).not.toBe(add(big, add(1, 1)));
  expect(bright.match(/proj_prims\[idx\]\.footprint\.w = -pl\.footprint\.w;/g)).toHaveLength(2);
  expect(bright.indexOf('pl.footprint.w = -pl.footprint.w;')).toBeGreaterThan(0);
  expect(bright.indexOf('pl.footprint.w = -pl.footprint.w;')).toBeLessThan(bright.indexOf('if (pl.footprint.w <='));
});
