import { valueOf } from '../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { lookKey, rampKey, said, underKey } from '../../../../src/app/views/page.dev';
import { drawsOnBare, findViews, viewOptions } from '../../../../src/app/views/cards.dev';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { views } from '../../../../src/engine/render/views/debug/views.dev';
import { FlatHost, FlatScene } from '../../../../src/engine/render/debug-picture/pass.gpu';
import { NEAR_M } from '../../../../src/engine/render/debug-picture/view';
import { cellLevel, itemTable, keepSince } from '../../../../src/engine/render/views/items.dev';
import { moved, rangeOf, readProbe } from '../../../../src/engine/render/views/values.dev';
import { RowsLook, type LookPlan } from '../../../../src/engine/render/views/rows.gpu';
import code from '../../../../src/engine/render/views/paint.wgsl?raw';
import type { FrameReading } from '../../../../src/engine/render/level/world';
import { spikes, type Beat } from '../../../../src/session/views/panels.dev';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { simulated } from '../../session/device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const W = 5, H = 5, FOCAL = 10;
const parsed = new WgslParser().parse(code.replace('texture_depth_2d', 'texture_2d<f32>').replace('textureLoad(depthAt, px, 0)', 'textureLoad(depthAt, px, 0).x') + `
  @group(1) @binding(0) var<storage, read_write> told: array<vec4f>;
  @compute @workgroup_size(1) fn tell(@builtin(global_invocation_id) id: vec3u) {
    let px = vec2i(id.xy);
    told[id.y * ${W}u + id.x] = vec4f(valueAt(px), f32(itemAt(px)), colourOf(valueAt(px)).rg);
  }`);
const texture = (data: Float32Array | Uint32Array, format: string) => ({ texture: [new Uint8Array(data.buffer)], descriptor: { format, size: [W, H], mipLevelCount: 1 } });
interface Given { what: number; axialM?: (x: number, y: number) => number; id?: (x: number, y: number) => [number, number]; items?: Uint32Array; count?: number; counts?: (x: number, y: number) => number[]; low?: number; high?: number; log?: boolean; palette?: number[] }
function tell({ what, axialM = () => 0, id = () => [1, 0], items = new Uint32Array(8), count = 0, counts = () => [0, 0, 0, 0], low = 0, high = 1, log = false, palette = [0, 0, 0, 1, 1, 1, 1, 1] }: Given) {
  const each = <T,>(f: (x: number, y: number) => T) => Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)));
  const params = new Float32Array(20), numbers = new Uint32Array(params.buffer);
  params.set([W, H, 0, 0, 1, 0, 1, 0, FOCAL, NEAR_M, low, high]);
  numbers.set([what, count], 12); params[14] = 1; params[15] = 1; numbers.set([Number(log), 0, palette.length / 4], 16);
  const out = new Float32Array(W * H * 4);
  new WgslExec(parsed).dispatchWorkgroups('tell', [W, H, 1], { 0: { 0: { uniform: params }, 1: texture(Uint32Array.from(each(id).flat()), 'rg32uint'),
    2: texture(Float32Array.from(each(axialM), m => m && NEAR_M / m), 'r32float'), 3: texture(Float32Array.from(each(counts).flat()), 'rgba32float'), 4: items, 5: new Float32Array(palette) }, 1: { 0: out } });
  return (x: number, y: number) => Array.from(out.subarray(4 * (y * W + x), 4 * (y * W + x) + 4));
}

it('tells the true distance along each ray, and nothing where nothing is or a sign stands', () => {
  const at = tell({ what: 0, axialM: (x, y) => y ? 1000 : x ? 0 : NEAR_M });
  expect(at(2, 2)[0]).toBeCloseTo(1000, 1);
  expect(at(4, 2)[0]).toBeCloseTo(1000 * Math.hypot(1, 2 / FOCAL), 1);
  expect(at(1, 0)[0]).toBe(-1);
  expect(at(0, 0)[0]).toBe(-1);
});

it('tells the tilt of a plane from its depths', () => {
  const slope = 1, axial = (x: number) => 100 / (1 - slope * (x - 2) / FOCAL);
  expect(tell({ what: 1, axialM: () => 100 })(2, 2)[0]).toBeCloseTo(0, 1);
  expect(tell({ what: 1, axialM: axial })(2, 2)[0]).toBeCloseTo(45, 0);
  expect(tell({ what: 1, axialM: () => 100, id: () => [3, 0] })(2, 2)[0]).toBe(-1);
});

const reading = {
  chosen: { ground: 2, stars: 1 },
  choices: [
    { level: 'ground', address: 'g/s/b/0/3/1/1', errorPx: .5, radiusPx: 90, distanceM: 1 },
    { level: 'ground', address: 'g/s/b/0/5/9/9', errorPx: 4, radiusPx: 20, distanceM: 2 },
    { level: 'stars', address: 'g/-2/0/1/1', errorPx: 0, radiusPx: 7, distanceM: 3 }],
  made: [{ level: 'ground', address: '', ends: [6, 0, 0, 0] }, { level: 'ground', address: '', ends: [18, 2, 0, 0] }, { level: 'stars', address: '', ends: [18, 2, 40, 0] }],
} as unknown as FrameReading;

it('finds the item that made a row, and gives its value', () => {
  const table = itemTable(reading, 'error', new Map(), 0);
  const ids: [number, number][] = [[1, 5], [1, 6], [2, 1], [3, 39], [3, 40]];
  const at = tell({ what: 4, items: table.words, count: table.count, id: x => ids[x]! });
  expect(ids.map((_, x) => at(x, 0)[1])).toEqual([0, 1, 1, 2, -1]);
  expect(ids.map((_, x) => at(x, 0)[0])).toEqual([.5, 4, 4, 0, -1]);
  expect(tell({ what: 4, items: table.words, count: table.count, id: () => [5, 0] })(0, 0)[0]).toBe(-1);
  const corners = itemTable(reading, 'corners', new Map(), 0), floats = new Float32Array(corners.words.buffer);
  expect([floats[4], floats[12], corners.words[21]]).toEqual([6, 12, 0]);
});

it('shows a seam only where two levels meet', () => {
  const table = itemTable(reading, 'level', new Map(), 0);
  const at = tell({ what: 5, items: table.words, count: table.count, id: x => x < 2 ? [1, 0] : x < 4 ? [1, 7] : [0, 0] });
  expect([0, 1, 2, 3, 4].map(x => at(x, 2)[0])).toEqual([0, 2, 2, 0, -1]);
});

it('reads counts by their channels and colours by powers of ten', () => {
  const at = tell({ what: 2, counts: x => [10 ** x, 7, 0, 7], low: 1, high: 10000, log: true });
  expect(at(3, 1)[0]).toBe(1000);
  expect(at(0, 1)[2]).toBeCloseTo(0, 5);
  expect(at(2, 1)[2]).toBeCloseTo(.5, 5);
  expect(at(4, 1)[2]).toBeCloseTo(1, 5);
});

it('reads levels from addresses, and forgets what has left the picture', () => {
  expect(reading.choices.map(cellLevel)).toEqual([3, 5, -2]);
  expect(cellLevel({ level: 'systems', address: 'g/s/3' })).toBeUndefined();
  const since = new Map([['ground g/s/b/0/3/1/1', 5], ['ground gone', 1]]);
  keepSince(since, reading.choices, 9);
  expect([...since.values()]).toEqual([5, 9, 9]);
  expect(new Float32Array(itemTable(reading, 'shown', since, 10).words.buffer)[4]).toBe(5);
});

it('reads the probe: the range, the share and what is under the pointer', () => {
  const floats = new Float32Array(64 * 37).fill(-1);
  floats.set([3, 9, 6], 0);
  floats.set([9, 1, 1, 250], 64 * 36);
  const values = readProbe(floats, 64);
  expect(values).toEqual({ least: 3, median: 6, most: 9, share: 3 / 2304, under: { what: 'surface', value: 9, item: 1, metres: 250 } });
  expect(rangeOf(values, true)).toEqual([3, 9]);
  expect(rangeOf({ share: 0 }, true)).toBeUndefined();
  expect([moved(undefined, [1, 2]), moved([1, 2], [1, 2.01]), moved([1, 2], [1, 3])]).toEqual([true, false, true]);
});

it('says for every view how the new engine shows it, or what it waits for', () => {
  for (const { id, onBare, channel, marks } of views) {
    const ways = [onBare?.look, onBare?.panel, onBare?.field, onBare?.part, onBare?.waits, channel, !onBare?.look && !channel && !onBare?.panel && !onBare?.part && (marks ?? (id === 'patches' || id === 'none'))].filter(Boolean);
    expect(ways.length, id).toBe(1);
  }
  expect(views.filter(v => drawsOnBare(v) && !v.id.startsWith('levels/')).length).toBeGreaterThan(28);
  const options = viewOptions([{ id: 'wind/streams', label: 'Wind streams', sentence: 'Draw the wind.', scale: '' }]);
  expect(options.filter(option => option.beside).map(option => option.id))
    .toEqual(views.filter(view => view.onBare?.look).map(view => view.id));
  expect(findViews(options, 'wind str').map(o => o.id)).toEqual(['wind/streams']);
  expect(findViews(options, 'triangles').map(o => o.id)).toEqual(expect.arrayContaining(['triangles', 'triangle-tiles']));
  expect(options.at(-1)!.drawn).toBe(false);
});

it('writes a key that can be read', () => {
  expect([said(1234567, 'm'), said(.25, 'm'), said(3.4e21, 'm'), said(2048, 'bytes'), said(1234.5, 'px')]).toEqual(['1,230 km', '250 mm', '110 kpc', '2.05 kB', '1,230 px']);
  const read = { id: 'depth', label: 'Depth', unit: 'm', colours: ['#ffffff', '#000000'], range: [1, 1e4] as const, logarithmic: true, under: { what: 'surface', value: 10, metres: 10, level: 'ground', address: 'a/b', errorPx: 1, radiusPx: 2 } };
  expect(rampKey(read).map(k => k.label)).toEqual(['1 m', '10 m', '100 m', '1 km', '10 km']);
  expect(rampKey(read)[0]!.colour).toBe('rgb(255 255 255)');
  expect(underKey(read)[0]!.label).toBe('Under the pointer: surface, 10 m, 10 m away');
  expect(lookKey([read, { ...read, label: 'Error' }]).map(k => k.label)).toEqual(expect.arrayContaining(['Left: Depth', 'Right: Error']));
});

it('names what a long gap was busy with, and says so when no step was', () => {
  const beat = (gapMs: number, upload: number): Beat => ({ atS: 0, gapMs, parts: { 'sending rows to the chip': upload, 'views of the spaces': .1 } });
  const { middleMs, long } = spikes([...Array.from({ length: 20 }, () => beat(8, 1)), beat(50, 40), beat(30, 1)]);
  expect(middleMs).toBe(8);
  expect(long.map(b => [b.gapMs, b.cause])).toEqual([[50, 'sending rows to the chip'], [30, 'not said by any step: the browser, the screen or another program']]);
});

it('draws nothing more while no view is on, and its own passes while one is', async () => {
  const { device, canvas, encoder } = simulated(), computed = { setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), end: vi.fn() };
  Object.assign(device, { createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }) });
  Object.assign(encoder, { copyTextureToBuffer: vi.fn(), clearBuffer() {}, beginComputePass: () => computed });
  const labels: string[] = [], begin = encoder.beginRenderPass;
  Object.assign(encoder, { beginRenderPass(d: GPURenderPassDescriptor) { labels.push(d.label!); return Object.assign(begin(), { setScissorRect: vi.fn(), setViewport: vi.fn() }); } });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4 });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene(), camera = defaultCamera(), frames = flightFrames(1);
  scene.mark(scene.space(frames.scene), 1, 1, 0, 0xffffffff, 2);
  host.draw(scene, camera, frames);
  expect(labels).toEqual(['Flat']);
  const look = valueOf(await RowsLook.create(device, 'bgra8unorm', host, () => {}));
  const plan = (what: LookPlan['what'], from: number, to: number): LookPlan => ({ what, colours: ['#000000', '#ffffff'], from, to, strength: 1, heard() {} });
  host.look = look;
  look.show([plan('tiles', 0, .5), plan('count', .5, 1)]);
  labels.length = 0;
  expect(host.draw(scene, camera, frames)).toBe(true);
  expect(labels).toEqual(['Flat', 'Look rows', 'Look counts', 'Look tiles', 'Look paint', 'Look probe', 'Look paint', 'Look probe']);
  look.show([]);
  look.limits = { fromM: 1, toM: 9 };
  labels.length = 0;
  host.draw(scene, camera, frames);
  expect(labels).toEqual(['Flat', 'Look plain']);
  expect(computed.dispatchWorkgroups).toHaveBeenCalled();
  host.look = undefined;
  labels.length = 0;
  host.redraw();
  host.draw(scene, camera, frames);
  expect(labels).toEqual(['Flat']);
});

it('measures detail on the actual triangles and ignores nearby lines and marks at borders', () => {
  const choices = [
    { ...reading.choices[0]!, address: '10/273/448/247/0>8/12/3/0/17>A1>ground 3/9/14/501' },
    { ...reading.choices[1]!, level: 'thing', detailLevel: 7 },
    reading.choices[2]!,
  ];
  const form = views.find(v => v.id === 'surface-level')!.onBare!.look!;
  expect(form.unit).toBe('level');
  expect(views.find(v => v.id === 'seams')!.onBare!.look!.item).toBe(form.item);
  const table = itemTable({ ...reading, choices }, form.item!, new Map(), 0);
  const ids: [number, number][] = [[1, 0], [1, 6], [2, 0], [3, 0], [0, 0]];
  const given = { items: table.words, count: table.count, id: (x: number) => ids[x]! };
  const level = tell({ what: 8, ...given }), seam = tell({ what: 5, ...given });
  expect(ids.map((_, x) => level(x, 1)[0])).toEqual([9, 7, -1, -1, -1]);
  expect(ids.map((_, x) => seam(x, 1)[0])).toEqual([2, 2, -1, -1, -1]);
});

it('probes material and shape numbers before exposure, overlay and palette mapping', () => {
  for (const what of [6, 7]) {
    const at = tell({ what, counts: x => [0.1, 0.2, 0.3, x - 1] });
    expect([0, 1, 2, 3, 4].map(x => at(x, 0)[0])).toEqual([-1, 0, 1, 2, 3]);
  }
});
