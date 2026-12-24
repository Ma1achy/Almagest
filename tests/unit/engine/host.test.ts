// The host of things (src/engine/surface): costs nothing when nothing stands anywhere, draws what stands, and puts a point where the spheres' trace would. On a device of bookkeeping; no graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { cameraFocalPx, defaultCamera, type CameraState } from '../../../src/core/camera';
import { convertVector } from '../../../src/core/frames';
import { bodyFrame, viewAxes, type Bands } from '../../../src/photometric/body/frame';
import { systemFrames, twoSuns } from '../../../src/photometric/body/scene';
import { flightFrames } from '../../../src/photometric/scene/frames';
import { FramesNow, seen } from '../../../src/engine/items';
import type { Cell, Item, Made } from '../../../src/engine/kind';
import { Jobs, type Crew } from '../../../src/engine/jobs';
import { boxOf, headOf, restKelvin, worldOf } from '../../../src/engine/surface/frame';
import { HEAD } from '../../../src/engine/surface/head';
import { ItemHost } from '../../../src/engine/surface/host';
import { seeCode } from '../../../src/engine/surface/pipes';
import { Pool, Room } from '../../../src/engine/surface/pool';
import { inFrame, standing } from '../../../src/engine/stand';
import { Things } from '../../../src/engine/things';
import { newFields } from '../../../src/engine/fields/stubs';
import { KINDS } from '../../../src/kinds/index';
import { greyBall, template } from '../../../src/kinds/template/index';
import { place } from '../../body/poses';

for (const [name, flags] of Object.entries({ GPUBufferUsage: ['UNIFORM', 'COPY_DST', 'STORAGE', 'INDEX', 'COPY_SRC'], GPUTextureUsage: ['RENDER_ATTACHMENT', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'COPY_DST'] })) { const had = (globalThis as any)[name]; if (!had || !had.COPY_DST) (globalThis as any)[name] = Object.fromEntries(flags.map((f, i) => [f, 1 << i])); }
const BANDS: Bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }, K = 10;

/** Notes what is made and what is recorded. */
function device() {
  const log: string[] = [], made: string[] = [], thing = (d: any) => ({ label: d.label, size: d.size, width: d.size?.[0], height: d.size?.[1], destroy() {}, createView: () => ({}) });
  const pass = (kind: string) => (d: any) => { log.push(`${kind} ${d.label}`); return { setPipeline: (p: any) => log.push(`use ${p.label}`), setBindGroup() {}, setViewport() {}, setScissorRect() {}, setIndexBuffer() {}, draw: (...a: number[]) => log.push(`draw ${a}`), drawIndexed: (...a: number[]) => log.push(`indexed ${a}`), dispatchWorkgroups: (...a: number[]) => log.push(`run ${a}`), end() {} }; };
  const make = (d: any) => { made.push(d.label); return { ...thing(d), ...d }; }, late = async (d: any) => make(d);
  const dev = { queue: { writeBuffer() {}, writeTexture() {} }, createBuffer: make, createTexture: make, createBindGroup: () => ({}), createSampler: () => ({}), createBindGroupLayout: make, createPipelineLayout: () => ({}), createShaderModule: make, createRenderPipelineAsync: late, createComputePipelineAsync: late } as unknown as GPUDevice;
  return { dev, log, made, enc: { beginRenderPass: pass('see'), beginComputePass: pass('light'), clearBuffer() {} } as unknown as GPUCommandEncoder };
}
function stage(dist: number, size: [number, number] = [640, 400]) {
  const scene = twoSuns(), frames = flightFrames(K, systemFrames(scene)), world = scene.spheres[2]!, ground = frames.solid![0]!.ground, up = [0.6, 0, 0.8] as const, R = world.radiusM + 100;
  const cell: Cell = { frame: ground.id, level: 0, at: [0, 0, 0] }, ball = (n: number, off = 0, r = 1): Item<any> => ({ n, place: { frame: ground.id, offset: [up[0] * R, off, up[2] * R], turn: standing(up, .4) }, data: greyBall(r) });
  const eyeG = [up[0] * R, -dist, up[2] * R] as [number, number, number], out = convertVector([0, 1, 0], ground, scene.frame), upS = convertVector([...up], ground, scene.frame), rel = convertVector(eyeG, ground, scene.frame), eye = rel.map((x, i) => x + world.position[i]!) as [number, number, number];
  const camera = { ...defaultCamera(size[0], size[1]), focalLength_mm: undefined, ...place(scene, K, eye, out as never, upS as never, 40) } as CameraState;
  const frame = bodyFrame(scene, camera, frames, BANDS);
  return { scene, frames, camera, frame, cell, ball, ground };
}
const own = { width: 640, height: 400, createView: () => ({}) };
function host(s: ReturnType<typeof stage>, crew?: Crew) {
  const g = device(), things = new Things(), body = { scene: s.scene, frame: s.frame, light: { ...own }, through: { ...own }, dist: { ...own }, land: { mean: () => null }, airy: (f: any) => { const row = f.order.findIndex((x: any) => x.air), b = f.order[row]; return { row, s: b, ground: [0, 1, 2].map(() => b?.albedo ?? 0) }; } } as any;
  let calls = 0;
  const h = new ItemHost(g.dev, body, things, { kinds: KINDS, jobs: () => { calls++; return new Jobs(crew ?? { size: 1, run: async (_k, _j, d) => template.jobs!.fine!.run(d as never) as Made, stop() {} }); }, onReady: () => {}, leftOut: () => left });
  let left = false;
  return { ...g, h, things, body, crews: () => calls, leave: () => { left = true; }, write: (seconds?: number) => h.write(s.camera, s.frames, BANDS, 1e-9, seconds) };
}
/** The sun view's few bytes and its one texel, which the ground's shaders bind. */
const SUN = ['sun view', 'sun square', 'sun square', 'sun square', 'sun depth'];
const later = () => new Promise(r => setTimeout(r, 5));

describe('without a thing', () => {
  it('nothing is made, nothing runs, and the layer is the spheres\' own', () => {
    const t = host(stage(20)); expect(t.write()).toBe(false); expect([t.h.on, t.made, t.crews(), t.h.ready]).toEqual([false, SUN, 0, true]); expect(t.h.layer).toBe(t.body); expect(t.h.layer.light).toBe(t.body.light);
  });
  it('things without a star system near say why they are not drawn', () => { const s = stage(20), t = host(s); t.things.put(s.cell, template, [s.ball(0)]); t.body.scene = null; expect(t.write()).toBe(false); expect(t.h.state.why).toContain('star system'); expect(t.made).toEqual(SUN); });
});

describe('a ball', () => {
  it('is drawn once its shaders are here, at level 0 first and the finest when it is made', async () => {
    const s = stage(4), t = host(s); t.things.put(s.cell, template, [s.ball(0)]);
    expect(t.write()).toBe(false); expect(t.h.ready).toBe(false); expect(t.h.layer).toBe(t.body); await later();
    expect(t.write()).toBe(true); expect(t.h.layer).not.toBe(t.body); t.h.encode(t.enc); expect(t.log.some(l => l.startsWith('draw 960,1,'))).toBe(true); expect(t.h.ready).toBe(false);
    await later(); t.write(); t.log.length = 0; t.h.encode(t.enc); expect(t.log.some(l => l.startsWith('indexed 15360,1,'))).toBe(true); expect(t.h.ready).toBe(true); expect(t.h.state).toMatchObject({ drawn: 1, waiting: 0, noRoom: 0, why: '' });
    expect(t.log.filter(l => l === 'see things seen')).toHaveLength(8); expect(t.h.state.casting).toBe(1); expect(t.write()).toBe(false);
  });
  it('draws the sun view when it is recorded, not when it was only planned, and once', async () => {
    const s = stage(8), t = host(s); t.things.put(s.cell, template, [s.ball(0)]); t.write(); await later(); t.write(); expect(t.h.shades).toBe(true); t.write(); expect(t.h.shades).toBe(true);
    t.h.encodeSun(t.enc); expect(t.log.filter(l => l === 'see sun view')).toHaveLength(3); t.write(); expect(t.h.shades).toBe(false); t.h.forget(); t.write(); expect(t.h.shades).toBe(true);
  });
  it('is cut into submissions of a fair size, and what is over the cap is counted', async () => {
    const s = stage(4000), t = host(s), many = Array.from({ length: 2000 }, () => greyBall(1)); let cuts = 0;
    const crowd = { ...template, levels: [{ ...template.levels[0], corners: 600 }], reachM: () => 60, piece: { row: { fixed: { a: 'f32' } }, values: () => ({ a: 0 }) } } as never; t.things.put(s.cell, crowd, Array.from({ length: 30 }, (_, n) => ({ ...s.ball(n, n * 5), pieces: many }))); t.things.put({ ...s.cell, level: 1 }, crowd, [{ ...s.ball(0), pieces: [...many, ...many] }]);
    t.write(); await later(); t.write(); expect(t.h.state).toMatchObject({ drawn: 20 }); expect(t.h.state.cut).toBeGreaterThan(0); t.h.encode(t.enc, () => cuts++); expect(cuts).toBeGreaterThanOrEqual(7 + 19); let inPass = 0; for (const l of t.log) { if (l.startsWith('see')) inPass = 0; if (l.startsWith('draw 600')) inPass += 600 * 2000; expect(inPass).toBeLessThanOrEqual(2e6); }
  });
  it('gives each group its own level, joins neighbours of one level, and never makes a draw too large', async () => {
    const s = stage(6), t = host(s), pieces = Array.from({ length: 400 }, () => greyBall(1)), q = s.ball(0).place.turn, ahead = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => inFrame(q, e as never)[1]!), groups = Array.from({ length: 40 }, (_, i) => ({ count: 10, at: ahead.map(x => x * i * 40) as never, reachM: 3 }));
    const row = { ...template, piece: { row: { fixed: { a: 'f32' } }, values: () => ({ a: 0 }) }, reachM: () => 1700 } as never; t.things.put(s.cell, row, [{ ...s.ball(0), pieces, groups }]); for (let i = 0; i < 4; i++) { t.write(); await later(); } t.h.encode(t.enc);
    const drawn = t.log.filter(l => l.startsWith('draw 60,') || l.startsWith('draw 960,') || l.startsWith('indexed')); expect(new Set(drawn.map(l => l.split(',')[0])).size).toBeGreaterThan(1);
    // Every piece in the picture is in one draw of a strip, and no draw is over a quarter of a submission.
    for (const l of drawn) { const [n, count] = l.replace(/^\w+ /, '').split(',').map(Number) as [number, number]; expect(n * count).toBeLessThan(5e5 + 1); } expect(t.h.state.cut).toBe(0);
  });
  it('lets what is put there late come in over some pictures, and is not finished before', async () => {
    const s = stage(30), t = host(s); t.things.put(s.cell, template, [s.ball(0)]); t.write(); await later(); for (let i = 0; i < 40; i++) t.write(1 / 60); await later(); t.write(1 / 60); expect(t.h.ready).toBe(true);
    // As the placer does it: with the host's clock, which stands at some 0.8 s now.
    t.things.index.put({ ...s.cell, level: 1 }, template, [s.ball(1, 3)], .75); let n = 0; do { t.write(1 / 60); n++; } while (!t.h.ready && n < 200); expect(n).toBeGreaterThan(20); expect(n).toBeLessThan(70);
  });
  it('of several meshes: a far level stands for all of it at once, near ones go group by group, and a mesh without a part is not drawn', async () => {
    const levels = [{ ...template.levels[0], corners: 30, whole: true, more: [{ corners: 0 }] }, { ...template.levels[1], corners: 300, more: [{ corners: 600 }] }, { error: () => ({ lengthM: 1e-9, light: 0 }), bytes: () => 0, corners: 900, more: [{ corners: 1200 }] }];
    const of = { ...template, levels, jobs: {}, reachM: () => 5, piece: { row: { fixed: { a: 'f32' } }, values: () => ({ a: 0 }) } } as never, draw = async (dist: number) => { const s = stage(dist), t = host(s); t.things.put(s.cell, of, [{ ...s.ball(0), pieces: Array.from({ length: 5 }, () => greyBall(1)), groups: [{ count: 1, at: [0, 0, 0], reachM: 1, mesh: 0 }, { count: 2, at: [0, 0, 0], reachM: 1, mesh: 1 }, { count: 2, at: [0, 0, 1], reachM: 1, mesh: 1 }] }]); t.write(); await later(); t.write(); t.h.encode(t.enc); return new Set(t.log.filter(l => /^draw (30|300|600|900|1200),/.test(l)).map(l => l.split(',').slice(0, 2).join())); };
    expect([...await draw(3000)]).toEqual(['draw 30,1']); expect([...await draw(9)].sort()).toEqual(['draw 300,1', 'draw 600,4']);
  });
  it('gives the layer back when it goes, or when its pass was left out', async () => {
    const s = stage(30), t = host(s); t.things.put(s.cell, template, [s.ball(0)]); t.write(); await later(); t.write(); expect(t.h.on).toBe(true); t.leave(); expect(t.write()).toBe(true); expect(t.h.layer).toBe(t.body);
    const u = host(s); u.things.put(s.cell, template, [s.ball(0)]); u.write(); await later(); u.write(); u.things.drop(s.cell); expect(u.write()).toBe(true); expect([u.h.on, u.h.ready]).toEqual([false, true]);
  });
  it('stands before the eye, on the world whose ground it is', () => {
    const s = stage(20), e = [...(() => { const x = new Things(); x.index.put(s.cell, template, [s.ball(0)]); return x.index; })().all()][0]!, v = seen(e, new FramesNow(s.camera, s.frames))!;
    expect(v.at[0]).toBeCloseTo(0, 5); expect(v.at[1]).toBeCloseTo(0, 5); expect(v.at[2]).toBeCloseTo(-20, 5);
    const row = worldOf(v, s.scene, s.frame), head = headOf(v, row, s.frame, newFields().seal(), s.frames); expect(s.frame.order[row]!.id).toBe('world'); expect(head.rise_km).toBeCloseTo(.1, 6);
    [0, 0, 1].forEach((x, i) => expect(head.up[i]).toBeCloseTo(x, 6)); expect(restKelvin(row, s.frame)).toBeGreaterThan(150); expect(restKelvin(row, s.frame)).toBeLessThan(400);
  });
});

it('a corner lands on the pixel whose ray the spheres\' trace sends through it, in every strip, inside its box', () => {
  const s = stage(6), x = new Things(); x.index.put(s.cell, template, [s.ball(0, 0, 2)]);
  const v = seen([...x.index.all()][0]!, new FramesNow(s.camera, s.frames))!, focal = cameraFocalPx(s.camera), pool = new Uint32Array(HEAD.words + 8), W = 640, H = 400;
  HEAD.write({ ...headOf(v, 0, s.frame, newFields().seal(), s.frames), row: HEAD.words + 2, made: 0, level: 0, item: 0, sort: 0, pieces: 0, there: 1, mesh: 0 }, pool, 0, () => 0); new Float32Array(pool.buffer)[HEAD.words + 2] = 2;
  const box = boxOf(v, s.camera, focal, .02)!;
  for (const [top, rows] of [[0, 56], [168, 56], [392, 8]] as const) {
    const out = new Float32Array(60 * 8), eye = new Float32Array([W, H, focal, .02, top, rows, 0, 0]);
    const code = seeCode(template).replace('@group(0) @binding(0) var<uniform> eye: Eye;', '@group(0) @binding(0) var<storage, read> given: array<f32>;').replaceAll('@vertex ', '').replace(/@fragment[\s\S]*$/, '').replaceAll('0xffffffffu', '0xffff00u').replace('fn see_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32)', 'fn see_corner(v: u32, i: u32)').replace('  let piece = i * PIECE_WORDS;', '  let eye = Eye(vec2f(given[0], given[1]), given[2], given[3], given[4], given[5], 0.0, 0.0);\n  let piece = 0u;').replace('@group(1) @binding(0) var<uniform> drawn: vec4u;', 'const drawn = vec4u(0u);').replace('let head = pool[piece];', 'let head = 0u;');
    new WgslExec(new WgslParser().parse(`${code}\n@group(0) @binding(3) var<storage, read_write> out: array<f32>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let c = see_corner(id.x, 0u); let o = 8u * id.x; out[o] = c.at.x; out[o + 1u] = c.at.y; out[o + 2u] = c.at.z; out[o + 3u] = c.at.w; let it = head_read(0u); let k = template_pose(it, 0u, id.x); let p = it.at + it.x * k.p.x + it.y * k.p.y + it.z * k.p.z; out[o + 4u] = p.x; out[o + 5u] = p.y; out[o + 6u] = p.z; }`)).dispatchWorkgroups('main', [60, 1, 1], { 0: { 0: eye, 1: pool, 2: new Uint32Array(16), 3: out } });
    for (let i = 0; i < 60; i++) {
      const [cx, cy, cz, cw, px, py, pz] = out.subarray(8 * i, 8 * i + 7) as unknown as [number, number, number, number, number, number, number];
      const col = (cx / cw + 1) / 2 * W, line = top + (1 - cy / cw) / 2 * rows;
      expect(col).toBeCloseTo(W / 2 - px / pz * focal, 1); expect(line).toBeCloseTo(H / 2 - py / pz * focal, 1); expect(.02 / (cz / cw)).toBeCloseTo(-pz, 3);
      expect(col).toBeGreaterThanOrEqual(box.x0); expect(col).toBeLessThanOrEqual(box.x1); expect(line).toBeGreaterThanOrEqual(box.y0); expect(line).toBeLessThanOrEqual(box.y1);
    }
  }
  expect(viewAxes(s.camera, s.frames, s.ground)).toHaveLength(3);
});

it('a thing stands upright, turned by its heading, and is not mirrored on the screen', () => {
  const s = stage(20), up = [.36, .48, .8] as const, q = standing(up, .7), at = (v: [number, number, number]) => inFrame(q, v), a = inFrame(standing(up, 0), [1, 0, 0]);
  at([0, 0, 1]).forEach((x, i) => expect(x).toBeCloseTo(up[i]!, 12)); expect(at([1, 0, 0]).reduce((n, x, i) => n + x * a[i]!, 0)).toBeCloseTo(Math.cos(.7), 12); expect(Math.hypot(...q)).toBeCloseTo(1, 12);
  // Seen from outside with x to the right and z up, y points away from the eye.
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => { const f = at(v as never), axes = viewAxes(s.camera, s.frames, s.ground); return axes.map(b => b[0]! * f[0] + b[1]! * f[1] + b[2]! * f[2]); }) as [number[], number[], number[]];
  // On right, down and back: a right-handed thing has a negative determinant there, as every real thing has.
  expect(x[0]! * (y[1]! * z[2]! - y[2]! * z[1]!) - x[1]! * (y[0]! * z[2]! - y[2]! * z[0]!) + x[2]! * (y[0]! * z[1]! - y[1]! * z[0]!)).toBeCloseTo(-1, 6);
});

describe('the pool', () => {
  it('never gives a place twice, joins what is given back, and grows', () => {
    const r = new Room(10, 1000); let state = 3; const random = () => (state = (state * 48271) % 2147483647) / 2147483647, held: [number, number][] = [];
    for (let i = 0; i < 4000; i++) { if (random() < .55) { const w = 1 + Math.floor(random() * 40), step = 1 + Math.floor(random() * 7), at = r.take(w, step); if (at >= 0) { expect(at % step).toBe(0); expect(at).toBeGreaterThanOrEqual(10); expect(at + w).toBeLessThanOrEqual(1000); for (const [a, n] of held) expect(at + w <= a || at >= a + n).toBe(true); held.push([at, w]); } } else if (held.length) { const [a, n] = held.splice(Math.floor(random() * held.length), 1)[0]!; r.give(a, n); } }
    for (const [a, n] of held) r.give(a, n); expect(r.left).toBe(990); expect(r.take(990)).toBe(10); r.grow(1100); expect(r.take(100)).toBe(1000);
    const p = new Pool(device().dev, 100, 2 ** 20), a = p.take(300000), b = p.take(400000); p.words[a] = 7; expect(p.words.length).toBe(2 ** 20); expect(b).toBeGreaterThanOrEqual(a + 300000); expect(p.words[a]).toBe(7); expect(p.take(2 ** 20)).toBe(-1);
  });
});
