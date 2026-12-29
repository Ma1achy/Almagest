import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/photometric/milky-way';
import { BallRows, bodyFrame, type Bands } from '../../src/photometric/body/frame';
import { radiance } from '../../src/photometric/body/planck';
import { fedHole, systemFrames, twoSuns } from '../../src/photometric/body/scene';
import { flightFrames } from '../../src/photometric/scene/frames';
import { BodyPass } from '../../src/photometric/body/pass';
import { gravityM, hottest, makeTables, reachRg, SHADOW_RG, thinDisc, useCore } from '../../src/photometric/body/hole/index';
import type { DiscTables } from '../../src/photometric/body/hole/core';
import { farAt } from '../../src/photometric/body/hole/far';
import { paths } from '../../src/photometric/lens/paths';
import { bentTo } from '../../src/photometric/lens/bend';
import { RayTable } from '../../src/photometric/lens/table';
import { eyeOf, HoleLayer, MOST, planckRows, rowsFor, SIDES, sideFor, TILE, tableDistance, turned, window as part } from '../../src/photometric/body/hole/layer';
import { HEAD, ROW } from '../../src/photometric/body/hole/rows';
import type { V3 } from '../../src/photometric/body/light';
import { place, unit } from '../body/poses';

const SECOND = 1n << 32n, scene = fedHole(), hole = scene.spheres[0]!.hole!, rg = gravityM(hole.disc.massSun), bands: Bands = { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The frame seen from so many degrees above the disc, at so many GM/c^2. */
const seen = (above: number, far: number, fov = 45) => {
  const a = above * Math.PI / 180, to: V3 = [Math.cos(a), 0, Math.sin(a)], eye = to.map(x => x * far * rg) as V3;
  return bodyFrame(scene, Object.assign(defaultCamera(800, 500), place(scene, K, eye, to.map(x => -x) as V3, [0, 0, 1], fov)) as CameraState, flightFrames(K, systemFrames(scene)), bands);
};
const axesOf = (f: ReturnType<typeof seen>) => [0, 1, 2].map(i => f.view(hole.axes.slice(3 * i, 3 * i + 3)));
let made: DiscTables, core: ArrayBuffer;
beforeAll(async () => { const b = readFileSync(new URL('../../src/photometric/body/hole/hole-disc.wasm', import.meta.url)); core = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; useCore(core); made = await makeTables(hole.disc); }, 60_000);

describe('a black hole with a disc', () => {
  it('makes nothing where there is none: no layer, buffer, texture or shader', () => {
    expect(HoleLayer.wanted(twoSuns())).toBe(false); expect(HoleLayer.wanted(scene)).toBe(true);
    const names: string[] = [], thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}) });
    Object.assign(globalThis, { GPUBufferUsage: {}, GPUTextureUsage: {}, GPUShaderStage: {} });
    const device = new Proxy({}, { get: (_, k) => k === 'queue' ? { writeBuffer() {}, writeTexture() {} } : k === 'limits' ? { maxTextureArrayLayers: 256, maxBufferSize: 2 ** 28, maxStorageBufferBindingSize: 2 ** 27 } : String(k).endsWith('Async') ? (d: { label?: string }) => { names.push(String(d.label)); return Promise.resolve(thing()); } : (d?: { label?: string }) => { names.push(String(d?.label)); return thing(); } }) as unknown as GPUDevice;
    const pass = new BodyPass(device), choose = (s: unknown) => (pass as unknown as { choose(s: unknown): void }).choose(s);
    choose(twoSuns()); expect(names.filter(n => n.includes('hole'))).toEqual([]);
    choose(scene); expect(names.some(n => n.startsWith('hole'))).toBe(true);
    // Left out after losses: nothing of it is made either.
    names.length = 0; const plain = new BodyPass(device); plain.without = id => id === 'hole'; (plain as unknown as { choose(s: unknown): void }).choose(scene); expect(names.filter(n => n.includes('hole'))).toEqual([]);
  });
  it('is a black ball wherever its disc is not drawn: left out, or still being made', () => {
    /** The light of the ball in what goes to the device. Its shaders are never ready here; `row`: a layer that has the disc of that sphere. */
    const glow = (o: { out?: boolean; row?: number; far?: number }) => {
      const sent: ArrayBufferLike[] = [], thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}) }), queue = { writeBuffer: (_: unknown, __: number, d: ArrayBuffer | ArrayBufferView) => { sent.push(ArrayBuffer.isView(d) ? d.buffer : d); }, writeTexture() {} };
      const pass = new BodyPass(new Proxy({}, { get: (_, k) => k === 'queue' ? queue : k === 'limits' ? { maxTextureArrayLayers: 256, maxBufferSize: 2 ** 28, maxStorageBufferBindingSize: 2 ** 27 } : String(k).endsWith('Async') ? () => new Promise(() => {}) : thing }) as unknown as GPUDevice);
      pass.scene = scene; pass.without = id => !!o.out && id === 'hole'; pass.size(800, 500);
      if (o.row !== undefined) Object.assign(pass, { choose() {}, drawn: [{ part: { id: 'hole' }, row: o.row, write() {}, entries: () => [] }], sets: new Map([['hole', thing()]]) });
      const far = o.far ?? 75; pass.write(Object.assign(defaultCamera(800, 500), place(scene, K, [far * rg, 0, .3 * far * rg], unit([-1, 0, -.3]), [0, 0, 1], 45)) as CameraState, flightFrames(K, systemFrames(scene)), 1, 1, bands);
      const at = BallRows.float('glow', 'r'), { balls } = pass.frame!; expect(sent).toContain(balls.buffer); return [...balls.subarray(at, at + 3)];
    };
    expect(glow({ out: true })).toEqual([0, 0, 0]); expect(glow({})).toEqual([0, 0, 0]); expect(glow({ row: -1 })).toEqual([0, 0, 0]);
    // As a point far off it has its disc's light, also while that is being made; and where the layer draws the disc over it nothing has changed.
    expect(Math.min(...glow({ far: 1e7 }))).toBeGreaterThan(0); expect(glow({ far: 1e7, out: true })).toEqual([0, 0, 0]); expect(Math.min(...glow({ row: 0 }))).toBeGreaterThan(0);
  });
  it('is seen from where the eye is, on right-handed axes, and its gas comes toward the eye on one side', () => {
    for (const above of [5, 30, 80, -20]) {
      const f = seen(above, 75), e = eyeOf(f.eyeKm[0]!, axesOf(f), rg / 1e3), l = Math.hypot(...e.eye);
      expect(l).toBeCloseTo(75, 6); expect(Math.asin(e.eye[2] / l) * 180 / Math.PI).toBeCloseTo(above, 6);
      expect(dot(e.fwd, e.eye) / l).toBeCloseTo(-1, 9); expect(dot(cross(e.right, e.up), e.fwd)).toBeCloseTo(-1, 9);
    }
  });
  it('has a layer as wide as its picture, up to a limit, in passes that never grow', () => {
    expect([1, 512, 513, 1100, 3000].map(p => sideFor(p))).toEqual([512, 512, 1024, 1536, 1536]); expect(sideFor(20, 1024)).toBe(1024); expect(MOST).toBe(1536);
    for (const s of SIDES) { expect(rowsFor(s) % 4).toBe(0); expect(rowsFor(s)).toBeGreaterThan(0); expect(rowsFor(s) * s).toBeLessThanOrEqual(16384); }
  });
  it('covers all the gas with the layer and no more than the picture', () => {
    const w = part([0, 0, -1000], 40, 700, 800, 500)!; expect(w.x + w.w / 2).toBeCloseTo(400, 0); expect(w.w).toBeGreaterThan(2 * 40 / 1000 * 700); expect(w.w).toBeLessThan(2.4 * 40 / 1000 * 700);
    expect(part([0, 0, 1000], 40, 700, 800, 500)).toBeNull(); expect(part([0, 0, -30], 40, 700, 800, 500)).toEqual({ x: 0, y: 0, w: 800, h: 500 }); expect(part([900, 0, -1000], 40, 700, 800, 500)).toBeNull();
  });
  it('uses one table of paths over a step of distance, with the way it looks changed by the rest', () => {
    for (const r of [8, 61.3, 900]) expect(Math.abs(tableDistance(r) / r - 1)).toBeLessThan(.0101);
    const eye: V3 = [0, 60, 5], fwd = unit([.1, -1, 0]), to = unit(eye.map(x => -x) as V3); expect(Math.acos(dot(turned(fwd, eye, 1.01), to)) * 1.01).toBeCloseTo(Math.acos(dot(fwd, to)), 9); expect(turned(fwd, eye, 1).every((x, i) => Math.abs(x - fwd[i]!) < 1e-12)).toBe(true);
  });
  it('takes its colour from the Planck law at its own heat, shifted by its motion and the hole, and from nothing else', () => {
    const rows = planckRows(bands), i = 700, T = 300 * 1e6 ** (i / 2047); [.62, .55, .45].forEach((um, c) => expect(Math.exp(rows[4 * i + c]!) / radiance(T, um)).toBeCloseTo(1, 4));
    // Two bands of one ray give one temperature, the third band agrees: gas of one heat sends black body light also after the shift.
    made.bands(bands); const l = 60, a = 5 * Math.PI / 180, eye = [0, l * Math.cos(a), l * Math.sin(a)], ray = (x: number, y: number) => { const f = [0, -Math.cos(a), -Math.sin(a)], u = [0, -Math.sin(a), Math.cos(a)], d = unit([0, 1, 2].map(k => f[k]! + (k ? 0 : -x) + y * u[k]!) as V3); return [...eye, ...d, 1e5]; };
    const side = (s: number) => { const o = made.look(Array.from({ length: 64 }, (_, k) => ray(s * (.14 + .1 * (k % 8) / 8), .004 * (Math.floor(k / 8) - 4))).flat()), t = [0, 0, 0]; for (let k = 0; k < 64; k++) for (let c = 0; c < 3; c++) t[c]! += o[4 * k + c]!; return t; };
    const left = side(-1), right = side(1), near = left[1]! > right[1]! ? left : right, away = near === left ? right : left;
    expect(near[1]! / away[1]!).toBeGreaterThan(3); expect(near[2]! / near[0]!).toBeGreaterThan(1.2 * away[2]! / away[0]!);
  });
  it('is dark in the middle and lets nothing through it', () => { made.bands(bands); const o = made.look([0, 40, 63, 0, -40 / Math.hypot(40, 63), -63 / Math.hypot(40, 63), 1e5]); expect(o[3]).toBe(0); expect(o[0]).toBe(0); });
  it('shows the same moment however it was reached, also at the age of the universe', () => {
    const year = 31_557_600n * SECOND;
    for (const t of [0n, 13_787_000_000n * year]) { const first = made.clocks(t); made.clocks(t - 977n * SECOND); expect(made.clocks(t)).toEqual(first); }
    expect(made.clocks(3n * year)).not.toEqual(made.clocks(4n * year));
    const o = made.rows(); expect(o).toHaveLength(4 * ROW.clocks); expect(o[HEAD.indexOf('ri')]).toBeCloseTo(6, 5); expect(o.every(Number.isFinite)).toBe(true); expect(hottest(hole.disc)).toBeGreaterThan(1000);
  });
  it('sends as a point what its own march gives this way, the same from above and below', () => {
    made.bands(bands); const face = (above: number) => seen(above, 1e4).balls[13]!, wide = (hole.disc.outerRg / SHADOW_RG) ** 2, angles = [7, 30, 75], sum = [0, 0, 0], n = 4;
    for (let k = 0; k < n; k++) { const o = made.far(angles, 48, 3e5 + 4e4 * k); angles.forEach((_, i) => { sum[i]! += o[3 * i + 1]! / n / 3.631e-32; }); }
    angles.forEach((a, i) => { const q = face(a) / wide / sum[i]!; expect(q, `${a}`).toBeGreaterThan(.75); expect(q).toBeLessThan(1.33); expect(face(-a) / face(a)).toBeCloseTo(1, 6); });
    expect(face(89) / wide / farAt(hole.disc, bands, 1)[1]).toBeCloseTo(1, 1); expect(reachRg(thinDisc(1e8, 1e-4, 26, 1))).toBe(39);
  });
  it('says where a bent ray comes from: straight on far from the hole, 4 GM/c^2 over the distance aside nearer, and nothing for one that falls in', () => {
    const r = 1000, all = new RayTable(Float32Array.from(paths(r, 256, 128).all), r); expect(all.round(.001)).toBeNull();
    // From the eye's place round the hole to where the ray goes: a straight one goes to pi less its angle.
    const bend = (turn: number) => all.round(turn)! - (Math.PI - turn);
    for (const turn of [.05, .1, .3, 1, 2]) { const b = r * Math.sin(turn), weak = 2 * (1 + Math.cos(turn)) / b; expect(bend(turn) / weak, `${turn}`).toBeGreaterThan(.93); expect(bend(turn) / weak).toBeLessThan(1.2); }
    // Between rows of the table it stays smooth to a tenth of a pixel of 3e-4.
    for (let t = .3; t < 2.5; t += .013) { const m = bend(t), h = .004; expect(Math.abs(m - (bend(t - h) + bend(t + h)) / 2)).toBeLessThan(3e-5 + 3 * h * h * m); }
    expect(bentTo(1e6, 4e-4)).toBeCloseTo(.01, 6);
  });
  it('is drawn from the store while the view moves, and whole once it rests; until then it is not finished', async () => {
    Object.assign(globalThis, { GPUBufferUsage: {}, GPUTextureUsage: {} }); const thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}), getCompilationInfo: async () => ({ messages: [] }) }), used: string[] = [];
    const device = { queue: { writeBuffer() {} }, createBuffer: thing, createTexture: thing, createSampler: thing, createBindGroup: thing, createShaderModule: thing, createComputePipelineAsync: async (d: { label: string }) => ({ ...thing(), label: d.label }) } as unknown as GPUDevice;
    const enc = { beginComputePass: () => ({ setPipeline: (p: { label: string }) => { used.push(p.label); }, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }), copyBufferToTexture() {} } as unknown as GPUCommandEncoder, layer = new HoleLayer(device, () => {});
    const draw = (above: number) => { used.length = 0; layer.write(seen(above, 75), bands, scene); layer.encode(enc); return [...new Set(used.filter(l => l.startsWith('hole march')))]; };
    Object.assign(globalThis, { GPUBuffer: class {} }); draw(30); for (let i = 0; i < 200 && !draw(30 + i * .01).length; i++) await new Promise(r => setTimeout(r, 10));
    for (const above of [40, 41, 42]) { expect(draw(above)).toEqual(['hole march']); expect(layer.waits).toBe(true); }
    expect(draw(42)).toEqual(['hole march whole']); expect(layer.waits).toBe(false); expect(draw(42)).toEqual([]); expect(draw(43)).toEqual(['hole march']); expect(layer.waits).toBe(true); layer.destroy();
  });
  it('marches the whole gas in small tiles that cover every texel once, and lets each go by itself', async () => {
    Object.assign(globalThis, { GPUBufferUsage: {}, GPUTextureUsage: {}, GPUBuffer: class {} }); const thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}), getCompilationInfo: async () => ({ messages: [] }) });
    let view = new Float32Array(0), label = '', gone = 0; const tiles: { x: number; y: number; w: number; h: number }[] = [];
    const device = { queue: { writeBuffer: (b: { label?: string }, _: number, v: Float32Array<ArrayBuffer>) => { if (b.label === 'hole strip') view = v; } }, createBuffer: (d: { label: string }) => ({ ...thing(), label: d.label }), createTexture: thing, createSampler: thing, createBindGroup: thing, createShaderModule: thing, createComputePipelineAsync: async (d: { label: string }) => ({ ...thing(), label: d.label }) } as unknown as GPUDevice;
    const enc = { beginComputePass: () => ({ setPipeline: (p: { label: string }) => { label = p.label; }, setBindGroup() {}, dispatchWorkgroups: (w: number, h: number) => { if (label !== 'hole march whole') return; const at = new Uint32Array(view.buffer)[19]!; tiles.push({ x: at >>> 16, y: at & 0xffff, w: 8 * w, h: 4 * h }); }, end() {} }), copyBufferToTexture() {} } as unknown as GPUCommandEncoder, layer = new HoleLayer(device, () => {}), f = seen(30, 75);
    for (let i = 0; i < 300 && !tiles.length; i++) { layer.write(f, bands, scene); gone = 0; layer.encode(enc, () => { gone++; }); if (!tiles.length) await new Promise(r => setTimeout(r, 10)); }
    const width = view[3]!, height = view[7]!, times = new Uint8Array(width * height); expect(tiles.length).toBeGreaterThan(8); expect(gone).toBeGreaterThanOrEqual(tiles.length);
    for (const t of tiles) { expect(t.w * t.h).toBeLessThanOrEqual(TILE[0] * TILE[1]); for (let y = t.y; y < Math.min(height, t.y + t.h); y++) for (let x = t.x; x < Math.min(width, t.x + t.w); x++) times[y * width + x]!++; }
    expect(times.every(k => k === 1)).toBe(true); layer.destroy();
  });
  it('asks for its core again after 1, 4 and 16 seconds, and then gives up', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {}); const real = globalThis.setTimeout; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // The broken core is refused in real time, off the clock that is moved by hand. So each step waits, however long that takes, until the next try is set or it gave up.
    const move = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); for (let i = 0; i < 2000 && !vi.getTimerCount() && !said.mock.calls.length; i++) await new Promise(r => real(r, 5)); };
    try {
      Object.assign(globalThis, { GPUBufferUsage: {}, GPUTextureUsage: {} }); const thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}), getCompilationInfo: async () => ({ messages: [] }) }), f = seen(30, 75); let asked = 0;
      const device = { queue: { writeBuffer() {} }, createBuffer: thing, createTexture: thing, createSampler: thing, createShaderModule: thing, createComputePipelineAsync: async () => thing() } as unknown as GPUDevice, layer: HoleLayer = new HoleLayer(device, () => { asked++; layer.write(f, bands, scene); });
      useCore(new ArrayBuffer(4)); layer.write(f, bands, scene); await move(10); expect(layer.waits).toBe(true); expect(said).not.toHaveBeenCalled();
      for (const s of [1, 4]) { const was = asked; await move(1000 * s - 300); expect(asked).toBe(was); await move(400); expect(asked).toBeGreaterThan(was); expect(said).not.toHaveBeenCalled(); }
      await move(16100); expect(said).toHaveBeenCalledTimes(1); expect(layer.waits).toBe(false); layer.destroy();
    } finally { vi.useRealTimers(); said.mockRestore(); useCore(core); }
  });
  it('shows one moment as one picture: with the clock stopped it draws on until all gas is of that moment', async () => {
    const lay = async (way: bigint[]) => {
      Object.assign(globalThis, { GPUBufferUsage: {}, GPUTextureUsage: {} }); let asked = 0; const thing = () => ({ destroy() {}, createView: () => ({}), getBindGroupLayout: () => ({}), getCompilationInfo: async () => ({ messages: [] }) });
      const device = { queue: { writeBuffer() {} }, createBuffer: thing, createTexture: thing, createSampler: thing, createShaderModule: thing, createComputePipelineAsync: async () => thing() } as unknown as GPUDevice, layer = new HoleLayer(device, () => { asked++; }), f = seen(30, 75), at = (t: bigint) => layer.write(f, bands, { ...scene, time: t });
      at(way[0]!); for (let i = 0; i < 200 && layer.waits; i++) await new Promise(r => setTimeout(r, 10));
      for (const t of way) at(t); await Promise.resolve(); /* what those asked for has come */ const end = way.at(-1)!; let more = 0; for (; more < 100; more++) { asked = 0; at(end); await Promise.resolve(); if (!asked) break; expect(layer.waits).toBe(true); }
      expect(layer.waits).toBe(false); layer.destroy(); return { at: layer.moments, more };
    };
    const hour = 3600n * SECOND, a = await lay([0n, hour, 2n * hour, 50n * hour]), b = await lay([50n * hour]); expect(a.at.every(t => t === 50n * hour)).toBe(true); expect(a.at).toEqual(b.at); expect(a.more).toBeLessThanOrEqual(33); expect(a.more).toBeGreaterThan(3);
  });
});
it('ships a core without the path of anyone\'s home folder', () => { expect(readFileSync(new URL('../../src/photometric/body/hole/hole-disc.wasm', import.meta.url), 'latin1')).not.toMatch(/\/(Users|home)\/|[A-Z]:\\Users/); });
