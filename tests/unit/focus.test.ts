/** What a lens leaves out of focus (observe/focus.ts, gpu/focus.ts, focus.wgsl): the law of the old programs' lens, nothing where no disc is half a pixel wide, light that is neither lost nor made, and the lenses of the old pictures. */
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../src/shaders/photometric/focus.wgsl?raw';
import renderer from '../../src/photometric/renderer.ts?raw';
import graph from '../../src/photometric/gpu/frame-graph.ts?raw';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { LIVING_ALONE } from '../../src/flora/sites/all';
import { CAUSED } from '../../src/flora/sites/caused';
import { nicheSky } from '../../src/flora/sites/niche';
import { PLACES } from '../../src/flora/sites/places';
import { filmDevice } from '../../src/photometric/film/device';
import { focusCode } from '../../src/photometric/gpu/focus';
import opening from '../../src/shaders/photometric/opening.wgsl?raw';
import film from '../../src/shaders/photometric/film.wgsl?raw';
import { BASE, FOCUS_FLOATS, LEVELS, REACH, ROWS, SIDE, blurPx, focusRow, hyperfocal, lensOf, mayBlur, oldShare, openingOf, pupilStamps, sharpPx, sharpRange, widthOf, type Lens } from '../../src/photometric/observe/focus';
import { OPENING_FLOATS, lensOut, openingRow, outline, shutAt, spikesOf, type Opening } from '../../src/photometric/observe/opening';
import type { ObsState } from '../../src/photometric/types';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/photometric/camera-optics';
import { defaultSessionState } from '../../src/session/renderer-session';
import { NAMED } from '../../src/ui/by-name';
import { LIVING_LENS } from '../../src/ui/old-lens';

const camera = { ...defaultCamera(1512, 945), mode: 'fly' as const } as CameraState, ideal = PHYSICAL_CAMERA_PRESETS.ideal_space, obs = (more: Partial<ObsState> = {}): ObsState => ({ ...defaultSessionState(1512, 945).obs, ...more });
const portra = (more: Partial<ObsState> = {}) => lensOf(obs({ filmDevice: 'portra', ...more }), camera, ideal, null)!;
/** 50 mm on 24 mm of film, 945 rows. */
const FOCAL = 945 * 50 / 24, WIDTH = .05 / 1.8, VIEW = { width: 1512, height: 945, focalPx: FOCAL, widthM: WIDTH };

describe('the lens', () => {
  it('spreads a point as rays through the whole of it do', () => {
    // trace.rs `ray`: from a place of the lens through the one place of the sharp plane. A point at the depth z is seen from the rim of the lens shifted by this on that plane, and so in the picture.
    for (const z of [.3, .62, 2, 40, 1e6]) { const sharp = .62, rim = .0055, onPlane = rim - rim * sharp / z; expect(blurPx(FOCAL, 2 * rim, z, sharp)).toBeCloseTo(Math.abs(2 * onPlane / sharp * FOCAL), 6); }
    // The thin lens of the books, focused at 2 m, 50 mm, f/1.8: infinity is spread over f^2 / (N (s - f)) = .712 mm. Framed as it stands, the film lies s f / (s - f) behind the lens, and all is counted in its angle.
    expect(blurPx(FOCAL, WIDTH, 1e9, 2) / FOCAL * 2 * .05 / 1.95 * 1e3).toBeCloseTo(.05 ** 2 / (1.8 * 1.95) * 1e3, 6);
  });
  it('is that of each camera, and none for telescopes and the ideal camera unless asked for', () => {
    expect(portra()).toMatchObject({ focalM: .05, ratio: 0, reads: 0, widest: 1.8, blades: filmDevice('portra').lens.blades, mode: 'auto', at: [.5, .5] }); expect(widthOf(portra())).toBeCloseTo(WIDTH, 9); expect(portra({ filmAutomatic: false, filmAperture: 8 }).ratio).toBe(8);
    expect(portra({ focusMode: 'off' })).toBeNull(); expect(portra({ focusMode: 'far' }).mode).toBe('far'); expect(portra({ focusMode: 'hand', focusM: 3 })).toMatchObject({ mode: 'hand', focusM: 3 }); expect(portra({ focusMode: 'hand' }).mode).toBe('auto'); expect(portra({ focusAt: [.2, .7] }).at).toEqual([.2, .7]);
    for (const c of Object.values(PHYSICAL_CAMERA_PRESETS)) expect(!!lensOf(obs(), camera, c, null), c.presetId).toBe(!!c.lens);
    expect(lensOf(obs({ focusMode: 'auto', apertureDiameterM: undefined }), camera, ideal, null)).toBeNull();
    const hubble = Object.values(PHYSICAL_CAMERA_PRESETS).find(c => !c.virtualCamera && c.centralObstructionRatio > .3)!; expect(lensOf(obs({ focusMode: 'hand', focusM: 1e6 }), camera, hubble, null)).toMatchObject({ widthM: hubble.apertureDiameterM, ring: hubble.centralObstructionRatio, pupil: hubble }); expect(lensOf(obs({ irisBlades: 6, irisTurnDeg: 90, irisCurve: 3, filmDevice: 'portra' }), camera, ideal, null)).toMatchObject({ blades: 6, curve: 1, turn: Math.PI / 2 }); expect(lensOf(obs({ focusMode: 'auto', apertureDiameterM: .02 }), camera, ideal, null)!.widthM).toBe(.02);
  });
  it('costs nothing where no disc can be half a pixel wide', () => {
    expect(mayBlur(null, FOCAL, .05)).toBe(false); expect(mayBlur(portra(), FOCAL, 4e5)).toBe(false); expect(mayBlur(portra(), FOCAL, 1.7)).toBe(true); expect(mayBlur(portra(), FOCAL, Infinity)).toBe(false); expect(mayBlur(portra({ focusMode: 'hand', focusM: 2 }), FOCAL, Infinity)).toBe(true);
    // Whatever is focused on, two depths beyond `near` differ by no more than it says.
    for (const near of [50, 109, 111]) for (const sharp of [near, 3 * near, 1e9]) for (const z of [near, 2 * near, 1e12]) if (!mayBlur(portra(), FOCAL, near)) expect(blurPx(FOCAL, WIDTH, z, sharp)).toBeLessThan(.5);
    expect(renderer).toContain('const scene = this.body.scene, lens = obs.drawn || '); expect(graph).toContain('enabled: (ctx) => !!ctx.b.focus && !!ctx.telescope && !ctx.filterRaster'); expect(graph).toContain('!ctx.b.focus &&');
    // With a pass that has run and found nothing, no pixel is written.
    expect(shader).toContain('let on = 2. * most >= lens.least && lit > 0u;'); expect(shader).toContain('if (w <= 0. && hides < 1e-3) { return; }');
  });
  it('says from where to where it is sharp', () => {
    const r = sharpRange(VIEW, 2); expect(r.from).toBeLessThan(2); expect(r.to).toBeGreaterThan(2); for (const z of [r.from, r.to]) expect(blurPx(FOCAL, WIDTH, z, 2)).toBeCloseTo(sharpPx(1512, 945), 9);
    // The tables for 35 mm film, 50 mm at f/1.8, .029 mm: 1.92 to 2.08 m at 2 m; all from 24 m on is sharp when focused at 48 m.
    expect(r.from).toBeCloseTo(1.92, 1); expect(r.to).toBeCloseTo(2.08, 1); const h = hyperfocal(VIEW); expect(h).toBeGreaterThan(44); expect(h).toBeLessThan(52); expect(sharpRange(VIEW, 1.001 * h).to).toBe(Infinity); expect(sharpRange(VIEW, 1.001 * h).from).toBeCloseTo(h / 2, 0); expect(sharpRange(VIEW, Infinity)).toEqual({ from: expect.closeTo(h, 6), to: Infinity });
  });
});

const fn = (name: string) => { const i = shader.indexOf(`fn ${name}(`); return shader.slice(i, shader.indexOf('\n}', i) + 2); }, struct = (name: string) => { const i = shader.indexOf(`struct ${name} {`); return shader.slice(i, shader.indexOf('\n}', i) + 2); };
describe('its shader', () => {
  it('has the numbers where they are written, and the sizes of the stamp', () => {
    const l: Lens = { widthM: 1, focalM: 2, ratio: 3, reads: 4, widest: 5, blades: 6, curve: .1, turn: .2, ring: .3, corner: 7, rimMm: 0, rimAsked: .5, mode: 'hand', focusM: 8, at: [.25, .5] }, row = focusRow(l, { width: 100, height: 60, stride: 112, focalPx: 9, packed: true, share: .5 }), out = new Float32Array(21); expect(row).toHaveLength(FOCUS_FLOATS);
    new WgslExec(new WgslParser().parse(`${struct('Lens')}\n@group(0) @binding(0) var<uniform> lens: Lens; @group(0) @binding(1) var<storage, read_write> o: array<f32>;
      @compute @workgroup_size(1) fn main() { o[0] = lens.size.y; o[1] = lens.stride; o[2] = lens.packs; o[3] = lens.focal_px; o[4] = lens.width_m; o[5] = lens.focal_m; o[6] = lens.ratio; o[7] = lens.how; o[8] = lens.focus_m; o[9] = lens.at.x; o[10] = lens.blades; o[11] = lens.corner; o[12] = lens.widest; o[13] = lens.share; o[14] = lens.reads; o[15] = lens.least; o[16] = lens.curve; o[17] = lens.turn; o[18] = lens.ring; o[19] = lens.rim_px; o[20] = lens.own; }`)).dispatchWorkgroups('main', 1, { 0: { 0: row, 1: out } });
    expect([...out]).toEqual([60, 112, 1, 9, 1, 2, 3, 1, 8, 25, 6, 7, 5, .5, 4, .5, .1, .2, .3, 1.2, 0].map(Math.fround));
    expect(focusCode()).toContain('fn unpack_light'); expect(shader).toContain(`const LEVELS = ${LEVELS}u;`); expect(shader).toContain(`const BASE = ${BASE}.;`); expect(shader).toContain(`const REACH = ${REACH};`); expect(shader).toContain(`const SIDE = ${SIDE};`); expect(shader).toContain(`const ROWS = ${ROWS}u;`); expect(shader).toContain(`@workgroup_size(${ROWS}) fn focus_stamp`); expect(shader).toContain('row * 169u'); expect(SIDE * SIDE).toBe(169); expect(row.byteLength % 16).toBe(0);
  });
  it('gives every disc whole to its levels, and no level one that is wider than its stamp', () => {
    const N = 400, rs = Array.from({ length: N }, (_, i) => .1 * 1.02 ** i), out = new Float32Array(N * LEVELS), code = (l: number) => `const LEVELS = ${LEVELS}u; const BASE = ${BASE}.; @group(0) @binding(0) var<storage, read> r: array<f32>; @group(0) @binding(1) var<storage, read_write> o: array<f32>; var<private> level: vec4u;\n${fn('takes')}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) { level = vec4u(${l}u, 0u, 0u, 0u); o[g.x] = takes(r[g.x]); }`;
    for (let l = 0; l < LEVELS; l++) { const o = new Float32Array(N); new WgslExec(new WgslParser().parse(code(l))).dispatchWorkgroups('main', [N, 1, 1], { 0: { 0: new Float32Array(rs), 1: o } }); out.set(o, l * N); }
    rs.forEach((r, i) => { let sum = 0; for (let l = 0; l < LEVELS; l++) { const t = out[l * N + i]!; sum += t; if (t > 1e-3 && r < REACH * 2 ** (LEVELS - 1)) expect(r / 2 ** l, `${r} at ${l}`).toBeLessThanOrEqual(REACH * 1.01); } expect(sum).toBeCloseTo(1, 4); });
  });
});

/** opening.wgsl run as it is. */
const O = (more: Partial<Opening> = {}): Opening => ({ widthM: .02, sharp: .5, focalPx: 2000, shut: 1, blades: 0, curve: 0, turn: 0, ring: 0, cut: [0, 0], rimPx: 0, ratio: 2.8, ...more });
const ask = (body: string, o: Opening, given: number[], n: number, each: number) => { const out = new Float32Array(n * each); new WgslExec(new WgslParser().parse(`${opening}\n@group(0) @binding(0) var<uniform> o: Opening; @group(0) @binding(1) var<storage, read> g: array<f32>; @group(0) @binding(2) var<storage, read_write> r: array<f32>;
  @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let i = id.x; ${body} }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: new Float32Array(openingRow(o)), 1: new Float32Array(given), 2: out } }); return [...out]; };
const N = 41, HALF = 20, disc = (o: Opening, radius: number, place = [0, 0]) => ask(`let off = vec2f(f32(i % ${N}u), f32(i / ${N}u)) - ${HALF}.; r[i] = lens_disc(o, off, g[0], vec2f(g[1], g[2]));`, o, [radius, ...place], N * N, 1), sum = (x: readonly number[]) => x.reduce((a, b) => a + b, 0);
describe('the opening', () => {
  it('is round wide open, and a polygon of its blades once it is closed a little', () => {
    expect(shutAt(5, 1.8, 1.8)).toBe(0); expect(shutAt(5, 2, 1.8)).toBeGreaterThan(.3); expect(shutAt(5, 2.2, 1.8)).toBe(1); expect(shutAt(9, 1.9, 1.8)).toBe(1); expect(shutAt(0, 8, 1.8)).toBe(0);
    // Flat in the middle of each blade, the corners between them, and the area of the round one whatever its form.
    for (const n of [3, 5, 6, 7, 9]) for (const curve of [0, .5, 1]) { const o = O({ blades: n, curve }), line = outline(o, 3600), area = line.reduce((t, [x, y], i) => { const [u, v] = line[(i + 1) % line.length]!; return t + (x * v - u * y) / 2; }, 0); expect(Math.abs(Math.abs(area) / Math.PI - 1), `${n} ${curve}`).toBeLessThan(curve % 1 ? .035 : .002);
      const r = line.map(([x, y]) => Math.hypot(x, y)), corners = r.filter((x, i) => x > r.at(i - 1)! && x >= r[(i + 1) % r.length]!).length; if (curve < 1) expect(corners, `${n} ${curve}`).toBe(n); else expect(Math.max(...r) - Math.min(...r)).toBeLessThan(1e-9); }
    // Turned by a blade it is itself again.
    const five = O({ blades: 5 }), turned = O({ blades: 5, turn: 2 * Math.PI / 5 }); for (const [x, y] of [[1, .2], [-.4, .9], [.1, -1]] as const) expect(lensOut(turned, x, y)).toBeCloseTo(lensOut(five, x, y), 9);
  });
  it('has the same form in the shader as in numbers, for all that binds it', () => {
    expect(openingRow(O())).toHaveLength(OPENING_FLOATS); const at = Array.from({ length: 60 }, (_, i) => [Math.sin(2.1 * i) * (1 + i % 4), Math.cos(3.3 * i) * (1 + i % 3)]);
    for (const o of [O(), O({ blades: 5 }), O({ blades: 7, curve: .3, turn: .4, shut: .6 })]) ask('r[i] = lens_out(o, vec2f(g[2u * i], g[2u * i + 1u]));', o, at.flat(), 60, 1).forEach((x, i) => expect(x).toBeCloseTo(lensOut(o, at[i]![0]!, at[i]![1]!), 4));
    const [r, behind, before] = ask('r[0] = lens_radius(o, 1e9); r[1] = lens_blur(o, 4.); r[2] = lens_blur(o, 1.);', O(), [0], 1, 3) as [number, number, number]; expect(2 * r).toBeCloseTo(blurPx(2000, .02, 1e9, 2), 3); expect(behind).toBeCloseTo(5, 4); expect(before).toBeCloseTo(-10, 4);
  });
  it('gives a point all of its light back, whatever the form, and none outside', () => {
    for (const o of [O(), O({ blades: 5 }), O({ blades: 6, turn: .3 }), O({ blades: 9, curve: .5 }), O({ ring: .4 }), O({ rimPx: 1.5 }), O({ cut: [.6, .4] })]) for (const r of [1, 2.5, 6, -6, 14]) {
      const d = disc(o, r, [.8, -.5]), s = sum(d), told = JSON.stringify([o, r]); expect(Math.abs(s - 1), told).toBeLessThan(Math.abs(r) < 2 ? .16 : .06);
      const [reach] = ask('r[0] = lens_reach(o, g[0]);', o, [r], 1, 1) as [number]; d.forEach((x, i) => { if (x > 0) expect(Math.max(Math.abs(i % N - HALF), Math.abs(Math.floor(i / N) - HALF)), told).toBeLessThanOrEqual(reach); });
    }
  }, 120000);
  it('stands on its head before the sharp plane, is a ring behind a mirror, narrows toward the corner, and is bright at its rim on one side of the focus and soft on the other', () => {
    const five = O({ blades: 5 }), a = disc(five, 12), b = disc(five, -12); a.forEach((x, i) => expect(b[a.length - 1 - i]).toBeCloseTo(x, 7)); expect(sum(a.map((x, i) => Math.abs(x - b[i]!)))).toBeGreaterThan(.05);
    const ring = disc(O({ ring: .5 }), 12), mid = N * HALF + HALF; expect(ring[mid]).toBe(0); expect(ring[mid + 9]).toBeGreaterThan(disc(O(), 12)[mid + 9]!);
    const count = (d: number[]) => d.filter(x => x > 0).length, eye = O({ cut: [.6, .6] }); expect(count(disc(eye, 12, [1, 1]))).toBeLessThan(.75 * count(disc(eye, 12, [0, 0]))); expect(count(disc(eye, 12))).toBe(count(disc(O(), 12)));
    const soft = disc(O({ rimPx: 2 }), 12), hard = disc(O({ rimPx: 2 }), -12); expect(soft[mid]).toBeGreaterThan(1.4 * soft[mid + 11]!); expect(hard[mid + 11]).toBeGreaterThan(1.4 * hard[mid]!);
  });
  it('lets rays start evenly all over it', () => {
    for (const o of [O(), O({ blades: 5 }), O({ blades: 6, turn: .5 }), O({ ring: .5 })]) {
      const n = 4096, u = Array.from({ length: n }, (_, i) => [(i + .5) / n, (i * .6180339887) % 1]).flat(), p = ask('let q = lens_point(o, vec2f(g[2u * i], g[2u * i + 1u])); r[2u * i] = q.x; r[2u * i + 1u] = q.y;', o, u, n, 2); let far = 0, inner = 0; const by = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) { const x = p[2 * i]!, y = p[2 * i + 1]!, l = lensOut(o, x, y); far = Math.max(far, l); if (l < Math.SQRT1_2) inner++; by[Number(x > 0) + 2 * Number(y > 0)]!++; }
      expect(far).toBeLessThan(1.0001); expect(Math.abs(inner / n - (o.ring ? 1 / 3 : .5))).toBeLessThan(.015); for (const q of by) expect(Math.abs(4 * q / n - 1)).toBeLessThan(.12);
    }
  });
  it('throws its spikes from the same blades: as many as an even number of them, twice an odd one, turned with it, none from round ones', () => {
    for (const [n, m] of [[5, 10], [6, 6], [7, 14], [8, 8], [9, 18]] as const) expect(spikesOf(O({ blades: n })), String(n)).toHaveLength(m); expect(spikesOf(O({ blades: 6, curve: 1 }))).toEqual([]); expect(spikesOf(O({ blades: 6, shut: 0 }))).toEqual([]);
    // Each is square to a straight edge: there the outline comes nearest to the middle.
    const o = O({ blades: 6, turn: .2 }); for (const a of spikesOf(o)) { const w = (t: number) => 1 / lensOut(o, Math.sin(a + t), Math.cos(a + t)); expect(w(0)).toBeLessThan(w(.1)); expect(w(0)).toBeLessThan(w(-.1)); }
    // The film's wings go the same ways.
    expect(film).toContain('let angle = 6.2831853*f32(blade)/f32(blades)+cfg[990].x;'); expect(film).toContain('let axis = vec2f(sin(angle),cos(angle));'); expect(opening).toContain('let a = (atan2(u.x, u.y) - o.turn) / one;');
  });
  it('is laid on texels by a telescope\'s own mirror as well', () => {
    const cam = Object.values(PHYSICAL_CAMERA_PRESETS).find(c => !c.virtualCamera && c.centralObstructionRatio > .3 && c.spiderVanes.length)!, s = pupilStamps(cam); expect(s).toHaveLength(ROWS * SIDE * SIDE); for (let i = 0; i < ROWS; i++) expect(sum([...s.subarray(i * 169, i * 169 + 169)])).toBeCloseTo(1, 4); expect(s[24 * 169 + 84]).toBeLessThan(.2 * s[24 * 169 + 84 + 4]!);
  });
  it('is told the same by the page and by the shader\'s law', () => {
    const v = { width: 1512, height: 945, focalPx: FOCAL }, wide = openingOf(portra(), v), shut = openingOf(portra({ filmAutomatic: false, filmAperture: 8 }), v); expect(wide).toMatchObject({ shut: 0, blades: 5, sharp: 0, ratio: 1.8 }); expect(wide.cut[0]).toBeGreaterThan(.5); expect(shut.shut).toBe(1); expect(shut.cut[0]).toBeLessThan(.01); expect(shut.widthM).toBeCloseTo(.05 / 8, 9); expect(shut.rimPx).toBeLessThan(.02 * wide.rimPx);
    expect(openingOf(null, v).widthM).toBe(0); expect(focusCode()).toContain('fn lens_point');
  });
});

describe('the lenses of the old pictures', () => {
  it('are those of their records', () => {
    // The records alone, without the land that is grown from them.
    const own: Record<string, unknown> = {}, told = (id: string) => (id in PLACES ? PLACES[id]!().view : id in CAUSED ? CAUSED[id]!().view : id.startsWith('n-') ? nicheSky(id) : {}) as { lens?: number; focus?: number } | undefined;
    for (const id of LIVING_ALONE) { const v = told(id); if (v?.lens) own[id] = { radiusM: v.lens, focusM: v.focus }; } expect(LIVING_LENS).toEqual(own); expect(Object.keys(own)).toHaveLength(11);
  }, 600000);
  it('stand in the scenes that open by name, and in no other', () => {
    const of = (id: string) => NAMED.find(n => n.id === id)!.make(0n).lens; expect(of('place-c-flowers')).toMatchObject({ radiusM: .0055, focusM: .62 }); expect(of('place-l-meadow')).toBeUndefined(); expect(of('ground-valley')).toBeUndefined();
    const s = NAMED.find(n => n.id === 'place-c-flowers')!, scene = s.make(0n), there = { ...camera, ...s.camera(scene, 1) } as CameraState, l = scene.lens!; expect(oldShare(l, there)).toBe(1);
    const at = (m: number) => ({ ...there, place: { ...there.place!, at: { ...there.place!.at, offset: there.place!.at.offset.map((x, i) => x + (i ? 0 : m)) } } }) as unknown as CameraState;
    expect(oldShare(l, at(.02))).toBe(1); const half = oldShare(l, at(.17)); expect(half).toBeGreaterThan(0); expect(half).toBeLessThan(1); expect(oldShare(l, at(.4))).toBe(0);
    expect(lensOf(obs(), there, ideal, scene)).toMatchObject({ widthM: .011, mode: 'hand', focusM: .62 }); expect(lensOf(obs({ lookChosen: true }), there, ideal, scene)).toBeNull(); expect(lensOf(obs({ focusMode: 'off' }), there, ideal, scene)).toBeNull(); expect(lensOf(obs({ filmDevice: 'portra' }), there, ideal, scene)!.focalM).toBe(.05);
  }, 600000);
});
