/** The three settings of docs/ports/port-engine-light.md: off they leave no trace, a scene with an exposure of its own is left alone, and each works by itself. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import meterWgsl from '../../src/shaders/photometric/meter-bins.wgsl?raw';
import histWgsl from '../../src/shaders/photometric/auto-exposure-hist.wgsl?raw';
import lookWgsl from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import commonWgsl from '../../src/shaders/photometric/look-common.wgsl?raw';
import { defaultCamera } from '../../src/core/camera';
import { FILM, GREY } from '../../src/graph/film-curve';
import { LOOKS, type Look } from '../../src/graph/looks';
import { LOOK_FLOATS, lookUniform } from '../../src/photometric/gpu/look';
import { UNLIT, litUse } from '../../src/photometric/body/develop';
import { BodyPass } from '../../src/photometric/body/pass';
import type { BodyFrame } from '../../src/photometric/body/frame';
import type { BodyScene } from '../../src/photometric/body/scene';
import { BUDGET, PIECES, PIECE_LINES, SUN_CELLS, SUN_SHEETS, SUN_VIEWS, SunViews, sunviewPart, turns } from '../../src/photometric/body/sunview';
import type { CameraState, FlightFrames } from '../../src/core/camera';

afterEach(() => vi.unstubAllGlobals());
const camera = { ...defaultCamera(800, 500), fovYDeg: 50, mode: 'fly' as const } as CameraState;
/** A ball `far` km off in the middle of the picture, or under the eye, with a sun at its side. */
function frame(far: number, o: { inside?: boolean; moonLeads?: boolean } = {}): BodyFrame {
  const eye = o.inside ? [0, -3390.5, 0] : [0, 0, -far], order = [{ id: 'world', radiusM: 3.39e6, albedo: .2 }, { id: 'sun', radiusM: 7e8 }, { id: 'moon', radiusM: 1e6, albedo: .1 }], pairs = new Float32Array(4 * 9);
  pairs.set([1e8, .3e8, 0, 7e5], 4); pairs.set([0, -4e5, 0, 1e3], 8);
  return { order, eyeKm: [eye, [1e8, .3e8, -1e8], [0, -4e5, 0]], pairs, sourceRow: o.moonLeads ? [2, 1] : [1] } as unknown as BodyFrame;
}
const scene = { spheres: [] } as unknown as BodyScene, all = { litExposure: true, litFilm: true };

describe('what the settings ask for', () => {
  it('is nothing among the stars, and nothing while they are off', () => {
    expect(litUse(null, null, camera, all)).toBe(UNLIT); expect(litUse(scene, frame(2e4), camera, {})).toBe(UNLIT); expect(litUse(scene, frame(2e4), camera, { litExposure: false, litFilm: false })).toBe(UNLIT);
    // A star or a hole alone, and a world that is a point.
    const alone = { ...frame(2e4), order: [{ id: 'hole', radiusM: 1e9 }], eyeKm: [[0, 0, -1e7]], sourceRow: [0], pairs: new Float32Array(4) } as unknown as BodyFrame;
    expect(litUse(scene, alone, camera, all)).toBe(UNLIT); expect(litUse(scene, frame(1e8), camera, all)).toBe(UNLIT);
    expect(UNLIT.film.share).toBe(0); expect(UNLIT.meter).toEqual(Array(12).fill(0));
  });
  it('is nothing where the scene fixes its exposure or the galaxy is exposed for', () => {
    expect(litUse(scene, frame(2e4), camera, all).film.share).toBe(1);
    expect(litUse({ ...scene, exposed: { ev: 3 } } as never, frame(2e4), camera, all)).toBe(UNLIT); expect(litUse(scene, frame(2e4), camera, { ...all, exposeForGalaxy: true })).toBe(UNLIT);
  });
  it('is one thing when both are on, and each has a meaning by itself', () => {
    const both = litUse(scene, frame(0, { inside: true }), camera, all), expo = litUse(scene, frame(0, { inside: true }), camera, { litExposure: true }), film = litUse(scene, frame(0, { inside: true }), camera, { litFilm: true });
    expect(both.film).toMatchObject({ share: 1, metered: true }); expect(both.meter[8]).toBe(1); expect(both.meter[9]).toBe(0); expect(both.meter[7]).toBe(1);
    expect(expo.film.share).toBe(0); expect(expo.meter.slice(0, 9)).toEqual(both.meter.slice(0, 9)); expect(expo.meter[9]).toBeCloseTo(2 ** (FILM.latitude - both.film.zone), 9);
    expect(film.film).toMatchObject({ share: 1, metered: false }); expect(film.meter).toEqual(UNLIT.meter);
  });
  it('goes by the sun and not by a moon that leads the lights of the night', () => {
    expect(litUse(scene, frame(0, { inside: true, moonLeads: true }), camera, all)).toEqual(litUse(scene, frame(0, { inside: true }), camera, all));
  });
});

describe('off means absent', () => {
  it('in the display: the look\'s numbers are those of before, and the film\'s are nought', () => {
    for (const look of Object.values<Look>(LOOKS)) for (const film of [undefined, UNLIT.film]) {
      const a = lookUniform(look, 945, 1, undefined, undefined, film); expect(a).toHaveLength(LOOK_FLOATS); expect([...a.slice(64)]).toEqual(Array(LOOK_FLOATS - 64).fill(0));
      expect([...a.slice(0, 64)]).toEqual([...lookUniform(look, 945, 1, undefined, undefined, { share: 1, zone: .8 }).slice(0, 64)]);
    }
  });
  it('in the display\'s shader: one test of the share stands before all that is new, and without it the text is that of before', () => {
    const body = lookWgsl.slice(lookWgsl.indexOf('fn look_output')), from = body.indexOf('  let share ='), to = body.indexOf('  let colour = display_primaries(drawn'), added = body.slice(from, to);
    expect(added.match(/^ {2}if \(share > 0\.\) \{$/m)).not.toBeNull(); expect(added.trimEnd().endsWith('}')).toBe(true);
    const was = body.replace(added, '').replace(/ {2}var drawn = (.*);\n {2}let colour = display_primaries\(drawn,/, '  let colour = display_primaries($1,');
    expect(was).toContain('let colour = display_primaries(look_colour(white_balance(vec3f(dot(look.m0.xyz,c),dot(look.m1.xyz,c),dot(look.m2.xyz,c))),t),u_cam_opt.p3>.5);'); expect(was).not.toMatch(/look\.film|look\.day|film_tone|film_colour/);   // the film of old worlds, any_film, is another
  });
  it('in the meter: every block weighs as before, and nothing is read for the film', () => {
    const line = meterWgsl.slice(meterWgsl.indexOf('  let glare = '), meterWgsl.indexOf('  let surface = ')), n = 24;
    const run = (sun: number[], side: number[]) => { const out = new Uint32Array(n), at = new Float32Array([...sun, ...side]);
      new WgslExec(new WgslParser().parse(`struct U { sun: vec4f, sky_side: vec4f } @group(0) @binding(0) var<storage, read> u_ae: U; @group(0) @binding(1) var<storage, read_write> o: array<u32>;
        @compute @workgroup_size(1) fn main() { for (var i = 0u; i < ${n}u; i++) { let cell = vec2u(i % 6u, i / 6u); let subject = 1. + .25 * f32(i); ${line} o[i] = blocks; } }`)).dispatchWorkgroups('main', 1, { 0: [at, out] }); return [...out]; };
    const plain = Array.from({ length: n }, (_, i) => 4 + i); expect(run([0, 0, 0, 0], [0, 0, 0, 0])).toEqual(plain);
    const sky = run([0, 0, 0, 0], [0, -1, 6, 1]); expect(sky[0]!).toBeLessThanOrEqual(plain[0]! / 2); expect(sky[23]).toBe(plain[23]); expect(run([2, 2, 6, 1], [0, 0, 0, 0])[0]).toBe(0);
    expect(histWgsl).toContain('var key = 0.;\n    if (u_ae.lit.x > 0.) { key = lit_key(); }'); expect(histWgsl).toContain('if (u_ae.lit.y > 0.) {');
  });
});

describe('one of them alone', () => {
  it('prints a light as far over grey as the film with its exposure does, when the look has its white there', () => {
    // Film alone takes the look's white for its own; exposure alone lays the look's white `latitude - zone` stops over the lit key. Together: the old way. All three agree on what white is.
    const zone = .8, key = 3.7, white = key * 2 ** (FILM.latitude - zone), light = 2.9, both = light * (GREY * 2 ** zone) / key, alone = light / white * (GREY * 2 ** FILM.latitude);
    expect(alone).toBeCloseTo(both, 12);
    const u = lookUniform(LOOKS.gallery, 500, 1, undefined, undefined, { share: 1, zone, metered: true }), v = lookUniform(LOOKS.gallery, 500, 1, undefined, undefined, { share: 1, zone, metered: false });
    expect(u[79]).toBeCloseTo(GREY * 2 ** zone, 6); expect(v[79]).toBe(0); expect([...u.slice(0, 79)]).toEqual([...v.slice(0, 79)]); expect(u[76]).toBeCloseTo(GREY * 2 ** FILM.latitude, 5); expect(commonWgsl).toContain('film: vec4f');
  });
});

/** A card that only counts. */
function card() {
  const live = new Set<object>(), log = { dispatched: [] as number[][], bytes: 0 };
  const thing = (bytes: number) => { const o = { bytes, size: bytes, destroy: () => { if (live.delete(o)) log.bytes -= bytes; }, createView: () => ({}) }; live.add(o); log.bytes += bytes; return o; };
  const pipe = { getBindGroupLayout: () => ({}) };
  vi.stubGlobal('GPUBufferUsage', { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 }); vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, STORAGE_BINDING: 8, COPY_DST: 2 });
  const device = { createBuffer: (d: { size: number }) => thing(d.size), createTexture: (d: { size: number[] }) => thing(d.size.reduce((a, b) => a * b, 1) * 16), createSampler: () => ({}), createShaderModule: () => ({}), createComputePipelineAsync: () => Promise.resolve(pipe), createBindGroup: () => ({}),
    queue: { writeBuffer() {}, writeTexture() {}, onSubmittedWorkDone: () => Promise.resolve() } } as unknown as GPUDevice;
  const enc = { beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups: (...n: number[]) => log.dispatched.push(n), end() {} }) } as unknown as GPUCommandEncoder;
  return { device, enc, log, live };
}
describe('the work of the views from the suns', () => {
  it('is cut into pieces, waits its turn in flight, and comes to an end', async () => {
    const { device, enc, log } = card(), v = new SunViews(device, () => ''), n = SUN_VIEWS * SUN_SHEETS, id = { id: 'g', unitPc: 1, parent: null }, ground = { ...id, id: 's/world/ground' };
    const f = { order: [{ id: 'world', radiusM: 3.39e6, albedo: .2 }, { id: 'a', radiusM: 7e8 }, { id: 'b', radiusM: 7e8 }], eyeKm: [[0, -3390.5, 0], [1e8, 0, 0], [0, 1e8, 0]], pairs: Float32Array.from([0, 0, 0, 3390, 1e8, 3e7, 0, 7e5, -1e8, 3e7, 1e6, 7e5, ...Array(24).fill(0)]), sourceRow: [1, 2], balls: new Float32Array(96) } as unknown as BodyFrame; f.balls[16] = 0; f.balls[22] = 1; f.balls.set([0, 1, 0], 20);
    const frames = { scene: ground, solid: [{ frame: { id: 's/world' }, ground }] } as unknown as FlightFrames, go = (pages: number, cut = false) => { v.write(f, 0, 0, camera, frames, pages, cut); const due = v.due; let cuts = 0; v.encode(enc, () => [], () => { cuts++; }); expect(cuts).toBe(due * PIECES); return due; };
    expect(go(1, true)).toBe(0); expect(v.waits).toBe(true); await new Promise(r => setTimeout(r, 0));
    // After a cut all at once, but no piece longer than its lines.
    expect(go(1, true)).toBe(n); expect(log.dispatched).toHaveLength(n * PIECES); for (const d of log.dispatched) expect(d).toEqual([SUN_CELLS / 8, PIECE_LINES / 8]); expect(PIECES * PIECE_LINES).toBe(SUN_CELLS); expect(v.waits).toBe(false);
    expect(go(1)).toBe(0);
    // Finer ground has come: two sheets a frame, every one in its turn, then none.
    const seen: number[] = []; for (let i = 0; i < 5; i++) seen.push(go(2)); expect(seen).toEqual([BUDGET, BUDGET, BUDGET, 0, 0]); expect(v.waits).toBe(false);
    v.destroy(); expect(log.bytes).toBe(0);
  });
  it('gives every sheet its turn though new ground comes in every frame', () => {
    const had = [0, 0, 0, 0, 0, 0], drawn = Array(6).fill(0); for (let t = 1; t <= 30; t++) for (const i of turns([0, 1, 2, 3, 4, 5], i => had[i]!)) { had[i] = t; drawn[i]++; }
    expect(Math.min(...drawn)).toBe(10); expect(Math.max(...drawn)).toBe(10); expect(turns([0, 1, 2, 3], i => i < 3 ? -1 : 0)).toEqual([0, 1, 2]);
  });
});
describe('the body pass', () => {
  it('makes the views for land under air unless the setting says no, and gives them back when the scene is left', () => {
    const { device, log } = card(), pass = new BodyPass(device), bare = log.bytes, world = { spheres: [{ id: 'w', air: {}, land: {}, albedo: .2 }, { id: 's' }] } as unknown as BodyScene, P = pass as unknown as { ask(s: BodyScene): { wanted: { part: { id: string } }[] }; giveBack(w: unknown[]): void };
    pass.hazeShadows = false; expect(P.ask(world).wanted).toEqual([]); expect(log.bytes).toBe(bare);
    pass.hazeShadows = true; const { wanted } = P.ask(world); expect(wanted.map(l => l.part)).toEqual([sunviewPart]); expect(log.bytes - bare).toBeGreaterThan(25.1e6); expect(log.bytes - bare).toBeLessThan(25.3e6);
    P.giveBack(wanted); expect((pass as unknown as { layers: unknown[] }).layers.filter(Boolean)).toHaveLength(1);
    P.giveBack([]); expect((pass as unknown as { layers: unknown[] }).layers.filter(Boolean)).toHaveLength(0);
  });
});
