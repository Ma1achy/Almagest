import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import trace from '../../src/kinds/planet/living/shaders/old-weather.wgsl?raw';
import { freeRetired } from '../../src/engine/gpu/retired';
import { COMES_MS, coarseOf, RAYS, WeatherLayer } from '../../src/kinds/weather/layer';
import type { Eye } from '../../src/engine/body/weather-view';

interface Plate { size: number[]; gone: boolean; /** Rays copied to each tile. */ rays: Map<string, number>; destroy(): void }
let clock = 0; const G = globalThis as Record<string, unknown>, kept = { B: G.GPUBufferUsage, T: G.GPUTextureUsage };
beforeEach(() => { clock = 0; vi.spyOn(performance, 'now').mockImplementation(() => clock); G.GPUBufferUsage = {}; G.GPUTextureUsage = {}; });
afterEach(() => { vi.restoreAllMocks(); G.GPUBufferUsage = kept.B; G.GPUTextureUsage = kept.T; });
const eye = (km: number, width = 400, height = 250): Eye => ({ at: [Math.cos(km / 6371), Math.sin(km / 6371), 0], altKm: 380, axes: [[0, 0, 1], [1, 0, 0], [0, -1, 0]], focalPx: 400, width, height, star: [0, 0, 1], shares: Array.from({ length: 3 }, () => Array.from({ length: 10 }, () => 0.1)) });
function layer(tiles = 100) {
  const live = new Set<Plate>(), l = Object.create(WeatherLayer.prototype) as WeatherLayer, buffer = () => ({ destroy() {} });
  const device = { createTexture: ({ size }: { size: number[] }) => { const t: Plate = { size, gone: false, rays: new Map(), destroy() { t.gone = true; live.delete(t); } }; live.add(t); return Object.assign(t, { createView: () => t }); },
    createBuffer: buffer, createBindGroup: ({ entries }: { entries: { binding: number; resource: Plate }[] }) => { expect(entries.some(e => e.resource.gone)).toBe(false); return {}; }, queue: { writeBuffer() {}, onSubmittedWorkDone: async () => {} } };
  const enc = { beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }),
    copyTextureToTexture: (_: unknown, { texture: t, origin }: { texture: Plate; origin: number[] }, size: number[]) => { expect(t.gone).toBe(false); expect(origin[0]! + size[0]!).toBeLessThanOrEqual(t.size[0]!); expect(origin[1]! + size[1]!).toBeLessThanOrEqual(t.size[1]!); const k = `${origin}`; if (size[0]! <= 16) t.rays.set(k, (t.rays.get(k) ?? 0) + 1); } };
  const block = () => ({ name: '', at: [1, 0, 0], sheets: [], vols: [], flow: [0, 0, 0], star: [0, 0, 1], words: [buffer(), buffer(), buffer()], wide: buffer(), spans: buffer(), toward: buffer(), dome: null });
  Object.assign(l, { device, world: { radiusKm: 6371, topKm: 19, hours: 48 }, frames: 0, ready: true, failed: false, making: false, block: block(), pipe: { getBindGroupLayout: () => ({}) }, lumps: {}, air: {}, sky: {}, way: {}, pictures: [], plates: new Set(), full: null, coarse: null, sheet: null, view: null, key: '', job: null, shown: null, under: null, tiles, steady: 0, again() {}, wantBlock() {}, time() {} });
  /** One frame of 16 ms: what the trace reads must be there until it is sent. */
  const frame = (v: Eye) => { clock += 16; l.update(v); const p = l.picture; l.encode(enc as never, { createView: () => ({}) } as never); if (p) expect((p.texture as unknown as Plate).gone).toBe(false); freeRetired(device as never); return p; };
  const large = (w = 400) => [...live].filter(t => t.size[0] === w).length;
  return { l, live, frame, large, renew: () => { Object.assign(l, { block: block(), job: null }); } };
}
const until = (done: () => boolean, step: () => void) => { let n = 0; while (!done()) { step(); if (++n > 5000) throw new Error('never at rest'); } return n; };

it('gathers all rays of a view that stands in one picture', () => {
  const { l, frame, large } = layer(), v = eye(0); until(() => !!l.picture && !l.waiting, () => { frame(v); expect(large()).toBeLessThanOrEqual(1); });
  const p = l.picture!, rays = [...(p.texture as unknown as Plate).rays.values()]; expect(p.same).toBe(1); expect(rays).toHaveLength(25 * 16); expect(new Set(rays)).toEqual(new Set([RAYS]));
});
it('holds no picture of the size of the view while the view moves, and lets the next one come in', () => {
  const { l, frame, large } = layer(), v = eye(0); until(() => !!l.picture && !l.waiting, () => frame(v));
  let km = 0; for (let i = 0; i < 12; i++) { const p = frame(eye(km += 1)); expect(p).not.toBeNull(); } expect(large()).toBe(0); expect(l.picture!.eye.width).toBe(coarseOf(v).width);
  // It stands: the share of its own picture grows from nothing to all without a step of more than a frame's.
  const rest = eye(km), shares: number[] = []; until(() => !l.waiting, () => { const p = frame(rest); expect(large()).toBeLessThanOrEqual(1); shares.push(p!.same); });
  for (let i = 1; i < shares.length; i++) { expect(shares[i]! - shares[i - 1]!).toBeGreaterThanOrEqual(0); expect(shares[i]! - shares[i - 1]!).toBeLessThan(16 / COMES_MS + 0.01); } expect(l.picture!.same).toBe(1);
});
it('has one picture of the size of the view at most, also where a step is short and maps are made', () => {
  for (const making of [false, true]) {
    const { l, frame, large, renew } = layer(10), v = eye(0); until(() => !!l.picture && !l.waiting, () => frame(v)); Object.assign(l, { making }); const was = l.picture!.texture, on = eye(0.5);
    expect(frame(on)!.texture).toBe(was); renew(); let i = 0; until(() => l.picture?.same === 1 && ++i > 900, () => { expect(frame(on)).not.toBeNull(); expect(large()).toBeLessThanOrEqual(1); }); expect(l.picture!.eye.width).toBe(400);
  }
});
it('goes over to new maps without beginning anew', () => {
  const { l, frame, large, renew } = layer(), v = eye(0); until(() => !!l.picture && !l.waiting, () => frame(v)); const t = l.picture!.texture as unknown as Plate; renew(); t.rays.clear();
  until(() => !l.waiting, () => { expect(frame(v)!.texture).toBe(t); expect(large()).toBe(1); }); expect(new Set(t.rays.values())).toEqual(new Set([2 * RAYS]));
});
it('follows a window that changes its size, and gives everything back', () => {
  const { l, live, frame, large } = layer(); for (const [w, h] of [[400, 250], [640, 400], [400, 250]] as const) { const v = eye(0, w, h); until(() => !!l.picture && l.picture.eye.width === w && !l.waiting, () => frame(v)); frame(v); expect(large(w)).toBe(1); }
  Object.assign(l, { sky: { destroy() {} }, way: { destroy() {} }, air: null, lumps: null, worker: null, waits: new Map() }); l.destroy(); expect(live.size).toBe(0);
});
it('is read in the strip where it was put', () => {
  // 100 x 63: the last of the four pieces is shorter.
  const w = 100, h = 63, rows = Math.ceil(h / 4), full = 250 + rows, i = trace.indexOf('fn old_carried('), code = trace.slice(i, trace.indexOf('\n', i)).replace('textureDimensions(t_cloud).y', `${full}u`).replace(/living\.moved\.w/g, '0.5').replace('living.was[2].w', `${h}.0`).replace('living.was[1].w', `${w}.0`);
  expect(code).not.toMatch(/living|t_cloud/); const out = new Float32Array(2 * h);
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n${code}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = old_carried(vec2u(7u, id.x)); out[2u * id.x] = f32(p.x); out[2u * id.x + 1u] = f32(p.y); }`)).dispatchWorkgroups('main', [h, 1, 1], { 0: { 0: out } });
  for (let y = 0; y < h; y++) { const k = Math.floor(y / rows); expect([out[2 * y], out[2 * y + 1]]).toEqual([k * w + 7, 250 + y - k * rows]); }
});
