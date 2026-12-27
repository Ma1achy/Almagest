import { readFileSync } from 'node:fs';
import { counted, tileRow } from '../body/loops';
import { expect, it, vi } from 'vitest';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bodyTraceCode, markedTrace } from '../../src/engine/body/pass';
import { bodyStrips, BodyTiles } from '../../src/engine/body/tiles';
import { groundTrace, listedTrace, shortTrace, sortCode, TILE_LIST, tileFlags } from '../../src/engine/body/tile-code';
import { livingScene } from '../../src/kinds/planet/living/example';
import { LivingPass } from '../../src/kinds/planet/living/pass';
import { LivingRows } from '../../src/kinds/planet/living/living';
import { flightFrames } from '../../src/universe/scene-frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/makers/galaxy/milky-way';
import { systemFrames } from '../../src/engine/body/scene';
import { place, sphere } from '../body/poses';
import { bodyFrame } from '../../src/engine/body/frame';
import { BALL_FLOATS } from '../../src/engine/body/ball-rows';
import type { Bands } from '../../src/core/bands';
import { parts } from './engine/trace-parts';
import { inlined } from './engine/inlined';
import { defaultCamera } from '../../src/core/camera';
import { opticalView, repeatOptics } from '../../src/engine/gpu/optical-frame';
import type { FrameTelemetry } from '../../src/engine/frame-telemetry';
import { ladder, ladderGroups, groupZero } from '../../tools/perf/body-ladder';

const bare = markedTrace();
const choose = (...ids: string[]) => parts.filter(p => ids.includes(p.id));
it('allocates one list slot even for the last partial tile, within a portable uniform block', () => {
  expect(4 * TILE_LIST).toBeLessThanOrEqual(16384);
  for (const [w, h] of [[1, 1], [756, 426], [3024, 1890], [8192, 8192], [16384, 13]] as const) {
    for (const count of [8, 32]) {
      const grid = bodyStrips(w, h, count);
      expect(grid.across * grid.rows).toBeLessThanOrEqual(TILE_LIST);
      expect(grid.rows * grid.count).toBeGreaterThanOrEqual(grid.high);
      expect(grid.rows * (grid.count - 1)).toBeLessThan(grid.high);
    }
  }
});

function bindings(code: string, entry = 'body_trace') {
  const parsed = new WgslReflect(code);
  expect(parsed.functions.length).toBe(code.replace(/\/\/.*$/gm, '').match(/\bfn \w+\(/g)!.length);
  const fn = parsed.entry.compute.find(f => f.name === entry)!;
  return fn.resources.filter(b => !b.group).map(b => b.binding).sort((a, b) => a - b);
}
it('uses the exact auto layouts of each reduced pipeline, including water and the two extended footprints', () => {
  for (const ids of [[], ['rings'], ['zodiac'], ['rings', 'zodiac']]) {
    expect(sortCode(bare, choose(...ids))).not.toContain('ring_hits');
    expect(bindings(sortCode(bare, choose(...ids)), 'sort_body')).toEqual([0, 1, 8, 15, ...ids.includes('rings') ? [17] : [], ...ids.includes('zodiac') ? [24] : []]);
  }
  for (const ids of [['sun'], ['giant'], ['sun', 'giant']]) {
    expect(bindings(sortCode(bare, choose(...ids)), 'sort_body')).toEqual([0, 1, 8, 15, 16]);
  }
  for (const mirror of [false, true]) for (const kind of ['clear', 'points', 'faces'] as const) {
    const text = shortTrace(bare, kind, mirror);
    expect(bindings(text)).toEqual([0, ...kind === 'clear' ? [] : [1, 2, 3, 4], 5, 6, 7, ...kind === 'clear' ? [] : [15, 16], ...mirror ? [25] : []]);
    expect(text).not.toContain('LandHit');
    expect(text).toContain('PACKED_BLACK');
    expect(text.includes('textureStore(water_mirror')).toBe(mirror);
    expect(inlined(text, 'body_trace').calls.has('face_light')).toBe(kind !== 'clear');
  }
  expect(shortTrace(bare, 'faces', false)).toContain('r_px > LAND_PX && b.land > 0.5');
  expect(bindings(listedTrace(bare))).toEqual(Array.from({ length: 17 }, (_, i) => i));
});

function classify(sine: number, xPx: number, ids: string[] = [], airKm = 0, living = false) {
  const code = sortCode(bare, []).split('struct BodyDispatch')[0]! + `
@group(1) @binding(0) var<storage, read_write> result: array<u32>;
@compute @workgroup_size(1) fn read_class(@builtin(global_invocation_id) id: vec3u) {
  result[id.x] = body_class(vec3u(id.x, 0u, 0u));
}`;
  const view = new Float32Array(16), balls = new Float32Array(BALL_FLOATS), air = new Float32Array(40000), result = new Uint32Array(33);
  view.set([33, 1, 100, 1]);
  const words = new Uint32Array(view.buffer);
  words[4] = 1; words[13] = tileFlags(choose(...ids)); words[14] = Number(living);
  const at = xPx / 100, len = Math.hypot(at, 1);
  balls.set([at / len, 0, -1 / len, 100, sine, Math.sqrt(1 - sine * sine), sine * 100, 10000 * (1 - sine * sine), at, 0, 1]);
  balls[15] = Number(!airKm && !living);
  air[1] = airKm;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('read_class', [33, 1, 1], { 0: { 0: words, 1: balls, 8: new Float32Array(26000), 15: air }, 1: { 0: result } });
  return [...result];
}
it('keeps both sides of a point across a tile edge, the ramp, air, stellar glow and unbounded parts', () => {
  expect(classify(.001, -.5).flatMap((k, i) => k ? [i] : [])).toEqual([14, 15, 16, 17]);
  expect(classify(.02, 0).slice(13, 20)).toEqual([0, 2, 2, 2, 2, 2, 0]);
  expect(classify(.07, 0, [], 5)[26]).toBe(3);
  expect(classify(.07, 0, [], 5)[32]).toBe(0);
  expect(classify(.07, 0, ['star'])[32]).toBe(4);
  expect(classify(.001, 0, ['bent'])[0]).toBe(4);
  expect(classify(.07, 0, ['living'], 0, true)[16]).toBe(3);
  expect(classify(.07, 0, ['living'], 0, true)[32]).toBe(0);
  expect(classify(.001, 0, ['living'], 0, true)[16]).toBe(1);
  expect(classify(.001, 0, ['sunview'], 1)[16]).toBe(3);
});

it('retains ground shadows and water while dropping the star and dust outside their footprints', () => {
  const parts = choose('living', 'rings', 'star', 'giant', 'zodiac', 'thingsun', 'gas');
  const ground = groundTrace(parts);
  expect(ground.map(p => p.id)).toEqual(['living', 'rings', 'thingsun', 'gas']);
  expect(groundTrace(choose('bent', 'living', 'star'))).toEqual(choose('bent', 'living', 'star'));
  expect(groupZero(bodyTraceCode(ground))).toEqual(groupZero(bodyTraceCode(parts)).filter(n => n !== 19 && n !== 24));
});

it('clears a new tile once and clears it again after occupied frames', () => {
  const sort = sortCode(bare, []);
  const body = sort.slice(sort.indexOf('fn submit_tile('), sort.indexOf('@compute'));
  const code = `
@group(0) @binding(0) var<storage, read_write> empty_tiles: array<u32>;
@group(0) @binding(1) var<storage, read_write> work: array<u32>;
${body}
@compute @workgroup_size(1) fn sequence() {
  for (var i = 0u; i < 8u; i++) { work[i] = select(0u, 1u, submit_tile(0u, work[i])); }
}`;
  const work = new Uint32Array([0, 0, 2, 1, 0, 0, 4, 0]);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('sequence', [1, 1, 1], { 0: { 0: new Uint32Array(1), 1: work } });
  expect([...work]).toEqual([1, 0, 1, 1, 1, 0, 1, 1]);
});

it('resets counts before each sort and reuses history only for the same trace and outputs', () => {
  const calls: string[] = [], buffers: string[] = [];
  const pipeline = { getBindGroupLayout: () => ({}) };
  const device = { createComputePipeline: () => pipeline, createShaderModule: () => ({}), createBindGroup: () => ({}),
    createBuffer: ({ label }: { label: string }) => { buffers.push(label); return { destroy() {} }; }, queue: { writeBuffer() {} } } as unknown as GPUDevice;
  const enc = { clearBuffer() { calls.push('reset'); }, beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, end() {},
    dispatchWorkgroups() { calls.push('sort'); }, dispatchWorkgroupsIndirect(_: unknown, at: number) { calls.push(String(at)); } }) } as unknown as GPUCommandEncoder;
  vi.stubGlobal('GPUBufferUsage', {});
  try {
    const tiles = new BodyTiles(device, markedTrace, () => pipeline as unknown as GPUComputePipeline);
    const plane = { width: 756, height: 426 } as GPUTexture;
    const scene = {} as GPUBindGroup;
    const draw = (light: GPUTexture, group: GPUBindGroup) => tiles.encode(enc, light, undefined, [], () => [], pipeline as unknown as GPUComputePipeline, group);
    draw(plane, {} as GPUBindGroup); draw(plane, scene); draw({ ...plane } as GPUTexture, scene);
    expect(buffers.filter(x => x === 'empty body tiles')).toHaveLength(2);
    expect(calls).toEqual(Array(24).fill(['reset', 'sort', '0', '16', '32', '48', '64']).flat());
    tiles.destroy();
  } finally { vi.unstubAllGlobals(); }
});

it('uses the retained optics in a settled debug frame and invalidates them with time, view and outstanding work', () => {
  const camera = defaultCamera(756, 426), debug = { shaderDebugMode: 3 };
  const view = opticalView(camera, debug, 1, 2n);
  const prior = { hierarchy: { spawnsThisFrame: 0 }, modelRebuilds: 2 } as FrameTelemetry;
  expect(repeatOptics(prior, view, view, 2, true)).toBe(true);
  expect(repeatOptics(prior, view, view, 2, false)).toBe(false);
  for (const key of ['unfinished', 'preparing', 'opticsPending', 'dustAccumulating', 'waiting']) {
    expect(repeatOptics({ ...prior, [key]: true }, view, view, 2, true)).toBe(false);
  }
  expect(opticalView({ ...camera, aim: [0, 1, 2] }, debug, 1, 2n)).not.toBe(view);
  expect(opticalView(camera, debug, 1, 2n, 1)).not.toBe(view);
  expect(opticalView(camera, debug, 1, 2n, undefined, .5)).not.toBe(view);
  for (const other of [opticalView(camera, debug, 1, 3n), opticalView({ ...camera, width: 757 }, debug, 1, 2n), opticalView(camera, {}, 1, 2n)]) {
    expect(repeatOptics(prior, other, view, 2, true)).toBe(false);
  }
});

it('counts the same page, horizon and texture work on a listed row in every ground probe', () => {
  expect([...tileRow(17, 24)]).toEqual([24 << 16, (24 << 16) | 8, (24 << 16) | 16]);
  for (const mode of ['now', 'even', 'free'] as const) {
    const code = counted(listedTrace(bare), mode);
    expect(code.match(/atomicAdd\(&tally\[22\]/g)).toHaveLength(2);
    expect(code).toContain('atomicAdd(&tally[23]');
    expect(code).toContain('body_tiles[tile / 4u]');
  }
});

it('uses the page already found only for the identical request and samples each material once', () => {
  expect(bare).toContain('height_on(f, level, s, page_level)');
  expect(bare).toContain('if (wanted != at) { s = page_spot(f, wanted); }');
  const sample = bare.slice(bare.indexOf('fn lie_on('), bare.indexOf('fn land_lie('));
  for (const field of ['land_state', 'land_cover']) expect(sample.split('read_page(' + field)).toHaveLength(2);
});

it('packs the first 256 poles of each lane without changing the order of the sum', () => {
  const text = bodyTraceCode(choose('star'));
  expect(text).not.toMatch(/var<private> star_near:/);
  expect(text).toContain('star_lane = (id.y % 8u) * 8u + id.x % 8u');
  expect(text).toContain('firstTrailingBit(bits)');
  expect(readFileSync('tools/stars/draw.py', 'utf8')).toContain('firstTrailingBit(unsigned bits)');
  expect(text).toContain('star_nears < 256u');
  const slots = new Uint32Array(3072);
  for (let lane = 0; lane < 64; lane++) {
    const poles = Array.from({ length: 1536 }, (_, i) => i).filter(i => i % (lane + 1) === 0 || i === 1535).slice(0, 256);
    for (const i of poles) { const slot = (i >>> 5) * 64 + lane; slots[slot] = slots[slot]! | 1 << (i % 32); }
    const read: number[] = [];
    for (let word = 0; word < 48; word++) for (let bits = slots[word * 64 + lane]!; bits; bits &= bits - 1) read.push(word * 32 + 31 - Math.clz32(bits & -bits));
    expect(read).toEqual(poles);
  }
});

it('keeps the mist hit array out of traces that cannot encounter mist', () => {
  expect(inlined(bare, 'body_trace').calls.has('mist_walk')).toBe(false);
  expect(inlined(bodyTraceCode(choose('mist')), 'body_trace').calls.has('mist_walk')).toBe(true);
});

it('keeps both arms of each timed pair on one pipeline and binds exactly the live resources', async () => {
  expect([8, 16, 32].map(n => ladderGroups(n, n))).toEqual([1, 2, 4]);
  expect(() => ladderGroups(64, 64)).toThrow('Probe square views');
  const steps = [...ladder(choose('star', 'rings', 'living', 'mist'), 4)];
  expect(steps.map(s => s.label)).toEqual(['one', 'empty', 'balls', 'bounded', 'private', 'bare', 'living', 'living+star', 'living+star+rings', 'living+star+rings+mist', 'direct']);
  for (const s of steps) {
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(groupZero(s.code).sort((a, b) => a - b)).toEqual(bindings(s.code));
    expect(s.code.includes('if (strip.z == 0u)')).toBe(!!s.pair);
    expect(s.code).toContain('place + vec3u(strip.xy, 0u)');
    if (s.pair) {
      expect(s.code).toContain('hit = land_hit(');
      expect(s.code.match(/textureStore\(water_mirror/g)!.length).toBeGreaterThanOrEqual(2);
    }
  }
  expect(groupZero(steps[1]!.code)).toEqual([0, 5, 6, 7, 25]);
  expect(steps[3]!.code).toContain('array<Ball, 4>');
  expect(steps[4]!.code).toContain('mist_list[strip.w % MIST_HITS]');
}, 120000);

it('tests each speck once per tile only when every disc stays a point across the view', () => {
  const balls = new Float32Array(2 * BALL_FLOATS);
  balls.set([.001, 1, 0, 0, -.005, 0, 1], 4);
  const screen = { balls, width: 32, height: 8, focal: 100 };
  const flags = tileFlags([], screen);
  expect(bare).toContain('const POINT_PX = 0.6;');
  expect(flags).not.toBe(0);
  for (const part of ['rings', 'zodiac', 'bent']) expect(tileFlags(choose(part), screen)).toBe(tileFlags(choose(part)));
  expect(tileFlags([], { ...screen, width: 1024 })).toBe(0);
  balls[BALL_FLOATS + 4] = .01;
  expect(tileFlags([], screen)).toBe(0);
  const code = sortCode(bare, []).split('struct BodyDispatch')[0]! + `
@group(1) @binding(0) var<storage, read_write> result: array<u32>;
@compute @workgroup_size(1) fn tiles(@builtin(global_invocation_id) id: vec3u) {
  result[id.x] = point_class(vec2u(id.x * 8u, 0u), 0u);
}`;
  const view = new Float32Array(16), result = new Uint32Array(4);
  view.set([screen.width, screen.height, screen.focal]);
  new Uint32Array(view.buffer)[4] = 1;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('tiles', 4, { 0: { 0: view, 1: balls }, 1: [result] });
  expect([...result]).toEqual([0, 1, 1, 0]);
});

it('keeps cloudy ground live while the visible weather settles and forgets it at point size', () => {
  const scene = livingScene('wet', { clouds: 'usual', waves: 'off' }), ball = sphere(scene, 'world');
  const k = MILKY_WAY_KPC_PER_UNIT, frames = flightFrames(k, systemFrames(scene));
  const data = new Float32Array(4 * LivingRows.rows);
  const clouds = { update: vi.fn(() => false), ready: true, passes: {}, settling: true };
  const pass = Object.assign(Object.create(LivingPass.prototype) as LivingPass, {
    clouds, store: { data, ball, globe: {}, write() {}, giant: {} }, waves: {}, stream: { update() {} },
    mirror: { width: 1, height: 1 },
  });
  const write = (radii: number) => {
    const camera = Object.assign(defaultCamera(256, 256), place(scene, k, [ball.position[0], 0, radii * ball.radiusM], [0, 0, -1], [0, 1, 0], 60));
    const bands: Bands = { channels: [[[.62, 1]], [[.55, 1]], [[.46, 1]]], z: 0 };
    const frame = bodyFrame(scene, camera, frames, bands);
    pass.write(frame, bands, scene, { camera, frames }, {} as never);
  };
  vi.stubGlobal('__livingReady', false);
  vi.stubGlobal('__livingSeen', false);
  try {
    write(2);
    expect(clouds.update).toHaveBeenCalledOnce();
    expect(pass.cloudsDrawn).toBe(false);
    expect(pass.holding).toBe(true);
    expect(pass.waits).toBe(true);
    write(1e5);
    expect(clouds.update).toHaveBeenCalledOnce();
    expect(pass.waits).toBe(false);
    expect(pass.holding).toBe(false);
    clouds.ready = false;
    clouds.update.mockReturnValue(true);
    write(2);
    expect(pass.cloudsDrawn).toBe(false);
    expect(pass.holding).toBe(true);
    LivingRows.writeSome({ head: { body: 2, clouds: 1, giant: 0, waves: 0 } }, data);
    expect(pass.footprint).toEqual({ live_row: 3, live_sky: 1 });
    LivingRows.writeSome({ head: { body: 0xffffffff, clouds: 0, giant: 0, waves: 0 } }, data);
    expect(pass.footprint).toEqual({ live_row: 0, live_sky: 0 });
  } finally { vi.unstubAllGlobals(); }
});
