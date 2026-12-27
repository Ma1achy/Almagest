/**
 * Pencil illustrations, alone or with watercolour on top (pencil.wgsl; docs/drawn-modes.md, 6.5). Every stroke hangs on the scene: hatching sits on the disc or on the
 * sky, as many as the page has room for; arms, the heart and the lines that find the shape are paths made once. The picture says where shade is wanted.
 */
import common from './common.wgsl?raw';
import wet from './wet.wgsl?raw';
import pencilWgsl from './pencil.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { generateProceduralSplats } from '../../../makers/galaxy/presets/procedural/index';
import { barTipRadius, evalSpiralKinematics, evalYoungMidplaneZ, spiralArmAngleAtR } from '../../../makers/galaxy/subsystems/galaxy-field';
import { name, noise1, noise3, unit } from '../placement/chance';
import { Pipes, compute, render, sheet } from '../pipes';
import { run, type KeyPart, type Pass, type Softener } from '../key/pass';
import { INSIDE } from './oil';
import { seated, type SeatSkin, type SeatView } from '../placement/seated';

export const pencilShader = () => resolveWgslModule('pencil.wgsl', { 'common.wgsl': common, 'wet.wgsl': wet, 'pencil.wgsl': pencilWgsl });
type Ctx = ReturnType<typeof generateProceduralSplats>['structureCtx'];
/** Places on a path, and words a stroke takes: width, pressure, number, kind; then the places, four words each. */
export const PLACES = 13, PATH_WORDS = 4 * (PLACES + 1);
/** Pixels a unit of the drawing: one at 980 lines. Below 0.6 a pencil's line would vanish. */
export const unitOf = (w: number, h: number, pen = 1) => Math.max(.6, Math.min(w, h) / 980) * pen;
export interface PencilPaths { data: Float32Array<ArrayBuffer>; count: number; /** Slope of the way things turn, outwards by along, and which way round: 1 or -1. */ slope: number; round: number }

/** Arms as sheaves of strokes, none of them the whole arm; the heart, gone round and round; light ovals and cross lines that were there first. */
export function pencilPaths(ctx: Ctx): PencilPaths {
  const p = ctx.params, out: number[] = [], bits = new Uint32Array(1), as = new Float32Array(bits.buffer), R = Math.min(2.7, Math.max(1.6, ...ctx.arms.map(a => a.rMax)));
  const lay = (id: number, width: number, press: number, kind: 0 | 1 | 2, at: (t: number) => readonly [number, number]) => { bits[0] = id; out.push(width, press, as[0]!, kind); for (let i = 0; i < PLACES; i++) { const [x, y] = at(i / (PLACES - 1)); out.push(x, y, kind === 1 ? evalYoungMidplaneZ(ctx, Math.max(.05, Math.hypot(x, y)), Math.atan2(y, x), x, y) : 0, 0); } };
  const plain = !ctx.placedPopulations && !p.irregularMode, arms = !plain || p.armStrength < .05 || p.flocc > .75 ? 0 : Math.min(p.arms, ctx.arms.length), oval = (r: number, from: number, wide: number, off: number) => (t: number) => { const a = from + wide * t, q = r + off * (t - .5); return [q * Math.cos(a), q * Math.sin(a)] as const; };
  if (!ctx.placedPopulations) {
    for (const [r, n] of [[R, 5], [R * .52, 4], [R * .16, 3]] as const) for (let k = 0; k < n; k++) { const id = name(3300 + n, k); lay(id, 1.3, .32, 0, oval(r * (1 + .05 * (unit(id, 3) - .5)), 6.283 * (k + .7 * unit(id, 2)) / n, 2.2 + 1.2 * unit(id, 1), .06 * (unit(id, 4) - .5))); }
    for (let k = 0; k < 4; k++) { const a = (k >> 1) * 1.571 + .012 * k, l = R * (1.12 + .1 * (k & 1)); lay(name(331, k), 1.2, .28, 0, t => [Math.cos(a) * l * (2 * t - 1), Math.sin(a) * l * (2 * t - 1)]); }
  }
  let slope = 0; if (arms) { const at = (r: number) => spiralArmAngleAtR(ctx, 0, r), r = Math.min(1, .6 * ctx.arms[0]!.rMax); slope = .02 * r / (r * (at(r * 1.01) - at(r * .99))); } const round = slope < 0 ? -1 : 1; if (!slope || !Number.isFinite(slope)) slope = .22; slope = Math.min(.6, Math.max(.08, Math.abs(slope)));
  for (let k = 0; k < arms; k++) { const r0 = p.bar > .3 ? barTipRadius(ctx) * .92 : .22, end = Math.min(R, ctx.arms[k]!.rMax) * 1.05, last = ctx.arms[k]!.rMax * .97, side = Math.sign(evalSpiralKinematics(ctx, Math.min(1, last)).dustPhaseRad) || -round; if (end <= r0) continue;
    const arm = (r: number) => r < last ? spiralArmAngleAtR(ctx, k, r) : spiralArmAngleAtR(ctx, k, last) + (spiralArmAngleAtR(ctx, k, last) - spiralArmAngleAtR(ctx, k, last * .96)) * (r / last - 1) / .04 * .8;
    // Firm on the lane's side, lighter outward, and a few loose ones between.
    for (const [n, off, spread, press, width] of [[30, .2, .13, .95, 2.4], [24, -.3, .2, .6, 1.9], [26, -.05, .32, .42, 1.7]] as const) for (let j = 0; j < n; j++) { const id = name(350 + k, j, Math.round(off * 100)), o = side * off + spread * (unit(id, 3) + unit(id, 4) - 1) * 1.6, l = .07 + .17 * unit(id, 1) ** 1.4, from = -.02 + (1.02 - l) * ((j + unit(id, 2)) / n), lean = .42 * (unit(id, 5) - .42);
      lay(id, width * (.7 + .6 * unit(id, 6)), press * (.6 + .6 * unit(id, 7)), 1, t => { const q = from + l * t, r = r0 * (end / r0) ** q, a = arm(r) + (o + lean * (t - .5)) * (1.5 - .7 * q) * .8 + .05 * noise3(377 + k, r * 3.1, 0, 0) + .03 * noise3(379 + k, r * 7, off * 4, 0); return [r * Math.cos(a), r * Math.sin(a)]; }); } }
  if (plain && p.bulge > .05) for (let j = 0; j < 13; j++) { const id = name(358, j), r = (.06 + .25 * unit(id, 1)) * (.6 + .8 * Math.min(1.2, p.bulgeSize ?? .5)); lay(id, 1.8, .5 + .4 * unit(id, 4), 2, oval(r, 6.283 * unit(id, 2), round * (1.2 + 2.6 * unit(id, 3)), .25 * r)); }
  if (plain && p.bar > .3) { const t0 = p.barAngleDeg * Math.PI / 180, c = Math.cos(t0), s = Math.sin(t0); for (let j = 0; j < 34; j++) { const id = name(359, j), v0 = .14 * p.barLen * (unit(id, 1) + unit(id, 2) - 1) * 1.6, a = (2 * unit(id, 3) - 1) * .75, l = .3 + .4 * unit(id, 4); lay(id, 1.8, .4 + .5 * unit(id, 5), 2, t => { const u = (a + l * (t - .5)) * p.barLen, v = v0 * (1 - .3 * a * a) + .02 * p.barLen * noise1(id, 3 * t); return [c * u - s * v, s * u + c * v]; }); } }
  return { data: Float32Array.from(out), count: out.length / PATH_WORDS, slope, round };
}

/** Layers of hatching: length, distance between strokes; three on the disc, two behind, three on a ball. The same numbers stand in pencil.wgsl. */
export const LAYERS = [{ long: 84, apart: 5.5 }, { long: 60, apart: 6.5 }, { long: 44, apart: 6.5 }, { long: 92, apart: 7 }, { long: 66, apart: 8 }, { long: 90, apart: 5.5 }, { long: 58, apart: 6 }, { long: 44, apart: 7 }] as const;
/** A planet, moon or star near by, on the picture's axes, its own radius as unit. */
export interface NearBall { at: V3; pole: V3; star: boolean; x: number; y: number; R: number }
type V3 = readonly [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unitary = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, plus = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
/** Most balls that are drawn as such. */
export const BALLS = 4;
/** The nearest balls large enough for an outline, from the body pass's own table (engine/body/frame.ts). One that fills the page is ground, not a ball. */
export function nearBalls(table: Float32Array | undefined, floats: number, u: ArrayLike<number>, h: number): NearBall[] {
  const out: NearBall[] = [], focal = u[15]!; if (table) for (let o = 0; o + floats <= table.length && out.length < BALLS; o += floats) { const sin = table[o + 4]!; if (!table[o + 10] || sin >= .95) continue; const cx = table[o + 8]!, cy = table[o + 9]!, far = table[o + 3]! / table[o + 6]!, R = focal * sin / Math.sqrt(1 - sin * sin) * Math.sqrt(1 + cx * cx + cy * cy); if (R < 10 || R > 3 * h) continue; const p: V3 = [table[o + 20]!, table[o + 21]!, table[o + 22]!];
    out.push({ at: [table[o]! * far, table[o + 1]! * far, table[o + 2]! * far], pole: Math.hypot(...p) > .5 ? unitary(p) : [0, 1, 0], star: table[o + 15]! > .5, x: u[3]! + cx * focal, y: u[7]! + cy * focal, R }); } return out;
}
/** Outline of each ball in many strokes, and the light circles that found it. They belong to the outline, not to the ground behind; they start from the ball's own pole. */
export function ballPaths(balls: readonly NearBall[], U: number): Float32Array<ArrayBuffer> {
  const out: number[] = [], bits = new Uint32Array(1), as = new Float32Array(bits.buffer); balls.forEach((b, i) => { const c = unitary(b.at), far = Math.hypot(...b.at), sin = 1 / far, cos = Math.sqrt(Math.max(0, 1 - sin * sin)), e = unitary(plus(b.pole, c, -(b.pole[0] * c[0] + b.pole[1] * c[1] + b.pole[2] * c[2]) + 1e-5)), g = cross(c, e), come = Math.min(1, Math.max(0, (b.R / U - 14) / 14));
    const ring = (id: number, kind: 3 | 4, from: number, turn: number, width: number, press: number, off: number, lean: number) => { bits[0] = id; out.push(width, press * come, as[0]!, kind); for (let k = 0; k < PLACES; k++) { const f = k / (PLACES - 1), a = 6.283185 * (from + turn * f), r = sin * (1 + (off + lean * (f - .5)) * U / b.R); const p = plus(plus([c[0] * cos, c[1] * cos, c[2] * cos], e, r * Math.cos(a)), g, r * Math.sin(a)); out.push(...p, 0); } };
    for (let k = 0; k < 4; k++) { const id = name(5000 + i, k); ring(id, 4, (k + .7 * unit(id, 2)) / 4, .3 + .3 * unit(id, 1), 1.2, .28, 6 * (unit(id, 3) + unit(id, 4) - 1), 6 * (unit(id, 5) - .5)); }
    for (let k = 0; k < 24; k++) { const id = name(5700 + i, k); ring(id, 3, (k + .7 * unit(id, 2)) / 24, .11 * (.6 + .8 * unit(id, 1)), 2.4 * (.7 + .7 * unit(id, 6)), .6 + .7 * unit(id, 7), 4 * (unit(id, 3) + unit(id, 4) - 1) - 1.2, 4 * (unit(id, 5) - .5)); } }); return Float32Array.from(out);
}
/** Most seats a frame, whatever the view. */
export const MOST = 40000;
const DISC = 3.1, seatWords = 12;
/** This frame's hatching: seats on the disc's plane and on the sky, by their size on the screen. `u`: the uniform of common.wgsl. */
export function pencilSeats(u: ArrayLike<number>, w: number, h: number, U: number, paths: Pick<PencilPaths, 'slope' | 'round'>, balls: readonly NearBall[] = []): { data: Float32Array<ArrayBuffer>; count: number } {
  const row = (k: number) => [u[4 * k]!, u[4 * k + 1]!, u[4 * k + 2]!] as const, a = row(0), b = row(1), c = row(2), shift = u[11]!, o = [u[12]!, u[13]!, u[14]!] as const, focal = u[15]!, cx = u[3]!, cy = u[7]!, dot = (p: readonly number[], q: readonly number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!, eye = [o[0] + c[0] * shift, o[1] + c[1] * shift, o[2] + c[2] * shift] as const, f: number[] = [], ids: number[] = [];
  const near: SeatView = { w, h, focal, eye, see: p => { const q = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], z = shift - dot(c, q), s = focal / Math.max(z, 1e-9); return [cx + dot(a, q) * s, cy + dot(b, q) * s, z, Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2])]; } }, far: SeatView = { w, h, focal, eye: [0, 0, 0], see: p => { const z = -dot(c, p), s = focal / (Math.abs(z) < 1e-6 ? 1e-6 : z); return [cx + dot(a, p) * s, cy + dot(b, p) * s, z, 1]; } };
  const up = eye[2] < 0 ? -1 : 1, disc: SeatSkin = { roots: [{ u: -DISC, v: -DISC, size: 2 * DISC, id: 321 }], scale: 1, nearest: .02, place: (x, y) => [x, y, 0], normal: () => [0, 0, up] };
  balls.forEach((ball, i) => { if (ball.star) return; const view: SeatView = { w, h, focal, eye: [0, 0, 0], see: p => { const z = -p[2], s = focal / (Math.abs(z) < 1e-9 ? 1e-9 : z); return [cx + p[0] * s, cy + p[1] * s, z, Math.hypot(...p)]; } }, skin: SeatSkin = { ...INSIDE, roots: INSIDE.roots.map(r => ({ ...r, id: r.id + 40 * (i + 1) })), nearest: undefined, place: (s, t) => plus(ball.at, INSIDE.place(s, t)), normal: p => plus(p, ball.at, -1) }, side = unitary(cross(ball.pole, unitary(ball.at))), axes = [ball.pole, unitary(plus(side, ball.pole, .55)), unitary(plus(side, ball.pole, -.5))] as const;
    for (const k of [5, 6, 7]) { const l = LAYERS[k]!; seated(view, skin, k, 1 / (l.long * l.apart * U * U), s => { if (ids.length >= 3 * MOST) return; f.push(...s.at, s.grown, ...axes[k - 5]!, unit(s.id, 3), 0, 0, 0, 0); ids.push(s.id, k, i); }, () => 1, 1); } });
  LAYERS.forEach((l, k) => { if (k > 4) return; const sky = k > 2; seated(sky ? far : near, sky ? INSIDE : disc, k, 1 / (l.long * l.apart * U * U), s => { if (ids.length >= 3 * MOST) return; const [x, y, z] = s.at; if (!sky && x * x + y * y > DISC * DISC) return;
    let way: readonly [number, number, number] = [Math.atan(paths.slope), paths.round, 0]; if (sky) { const q = Math.hypot(x, y) || 1, t = .9 - .48 * (k - 3) + .22 * (unit(s.id, 12) - .5) + .2 * noise3(43, 3 * x, 3 * y, 3 * z), C = Math.cos(t), S = Math.sin(t); way = [-y / q * C - z * x / q * S, x / q * C - z * y / q * S, q * S]; }
    f.push(x, y, z, s.grown, ...way, unit(s.id, 3), 0, 0, 0, 0); ids.push(s.id, k, 0); }, () => 1, 1); });
  const data = Float32Array.from(f), n = new Uint32Array(data.buffer); for (let i = 0; i < ids.length; i += 3) for (let k = 0; k < 3; k++) n[4 * i + 8 + k] = ids[i + k]!; return { data, count: data.length / seatWords };
}

const HATCH = 26, LINE = 50;
export class PencilPart {
  readonly pipes: Pipes<Record<'shapes' | 'shades' | 'pour', GPUComputePipeline> & Record<'hatch' | 'path' | 'mark', GPURenderPipeline>>; private readonly module: GPUShaderModule; private sheets: Partial<Record<string, Pipes<{ sheet: GPURenderPipeline }>>> = {}; private readonly linear: GPUSampler; private paths?: GPUBuffer; private rims?: GPUBuffer; private readonly balls: GPUBuffer; private seats?: GPUBuffer; private of?: PencilPaths; private made: (GPUTexture | GPUBuffer)[] = []; private passes: { form: Pass[]; halo: Pass[]; tone: Pass[]; pour: Pass[] } = { form: [], halo: [], tone: [], pour: [] }; private last?: GPUTexture; private tones?: GPUTexture; private amounts?: GPUTexture; private lead?: GPUTexture; private groups: Partial<Record<string, GPUBindGroup>> = {};
  /** Strokes of the last frame: seats of hatching, paths, squares for small things. */
  asked = { seats: 0, paths: 0, marks: 0, balls: 0 };
  constructor(private readonly device: GPUDevice, private readonly uniform: GPUBuffer, private readonly paper: GPUTexture, private readonly lattice: GPUTexture, private readonly softener: Softener, private readonly format: GPUTextureFormat) {
    this.balls = device.createBuffer({ label: 'pencil balls', size: 48 * BALLS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const module = this.module = device.createShaderModule({ code: pencilShader(), label: 'drawn pencil' }), pipe = (entryPoint: string) => compute(device, module, 'pencil ' + entryPoint, entryPoint), add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
    const draw = (entryPoint: string) => render(device, 'pencil ' + entryPoint, { label: 'pencil ' + entryPoint, layout: 'auto', vertex: { module, entryPoint }, fragment: { module, entryPoint: 'fs_lead', targets: [{ format: 'r16float', blend: { color: add, alpha: add } }] }, primitive: { topology: 'triangle-strip' } });
    this.pipes = new Pipes({ shapes: pipe('shapes'), shades: pipe('shades'), pour: pipe('pour'), hatch: draw('vs_hatch'), path: draw('vs_path'), mark: draw('vs_mark') }); this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  }
  private store(label: string, f: Float32Array<ArrayBuffer>, old?: GPUBuffer) { let b = old; if (!b || b.size < f.byteLength) { b?.destroy(); b = this.device.createBuffer({ label, size: Math.max(224, Math.ceil(f.byteLength * 1.3 / 48) * 48), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.groups = {}; } if (f.byteLength) this.device.queue.writeBuffer(b, 0, f); return b; }
  /** The last pass, for the drawing alone, both, or the colour alone. */
  sheet(what: 'pencil' | 'both' | 'colour') { return this.sheets[what] ??= new Pipes({ sheet: sheet(this.device, this.module, 'pencil sheet ' + what, 'vs_sheet', 'fs_' + what, this.format) }); }
  take(p: PencilPaths) { this.of = p; this.paths = this.store('pencil paths', p.data, this.paths); }
  private prepare(seen: GPUTexture, key: KeyPart) {
    this.clear(); this.last = seen; const d = this.device, W = seen.width, H = seen.height, quarter = (label: string) => this.texture(label, Math.ceil(W / 4), Math.ceil(H / 4)), form = quarter('pencil shapes'), tones = this.tones = quarter('pencil shades'), amounts = this.amounts = this.texture('pencil colours', W, H), P = this.passes;
    this.lead = d.createTexture({ label: 'pencil lead', size: [W, H], format: 'r16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.made.push(this.lead);
    const pass = (pipe: GPUComputePipeline, to: GPUTexture, entries: GPUBindGroupEntry[]): Pass => ({ pipe, x: Math.ceil(to.width / 8), y: Math.ceil(to.height / 8), group: d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...entries, { binding: 13, resource: to.createView() }] }) }), t = (binding: number, x: GPUTexture) => ({ binding, resource: x.createView() }), u = { binding: 0, resource: { buffer: this.uniform } }, s = { binding: 11, resource: this.linear };
    P.form = [pass(this.pipes.all.shapes, form, [t(1, seen), t(12, key.around!), s, { binding: 16, resource: { buffer: this.balls } }])]; const around = this.softener.soft(form, 'pencil halo', 2, 60, P.halo, this.made);
    P.tone = [pass(this.pipes.all.shades, tones, [u, t(2, form), t(3, around), t(9, this.lattice), s])]; P.pour = [pass(this.pipes.all.pour, amounts, [u, t(4, tones), t(9, this.lattice), t(10, key.near!), s])];
  }
  private texture(label: string, w: number, h: number) { const t = this.device.createTexture({ label, size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }); this.made.push(t); return t; }
  /** `what`: the drawing alone, both, or the colour alone. `things`: small things, and how many squares hold them. `between` may submit what is encoded so far. */
  encode(enc: GPUCommandEncoder, seen: GPUTexture, key: KeyPart, things: GPUBuffer, squares: number, u: ArrayLike<number>, U: number, target: GPUTextureView, what: 'pencil' | 'both' | 'colour', near: readonly NearBall[], between?: () => void) {
    if (this.last !== seen) this.prepare(seen, key); const d = this.device, pipes = this.pipes.all, seats = pencilSeats(u, seen.width, seen.height, U, this.of!, near), rims = ballPaths(near, U), rimCount = rims.length / PATH_WORDS, table = new Float32Array(12 * BALLS); near.forEach((b, i) => table.set([...b.at, Number(b.star), ...b.pole, 0, b.x, b.y, b.R, 1], 12 * i)); d.queue.writeBuffer(this.balls, 0, table); this.rims = this.store('pencil limbs', rims, this.rims); this.seats = this.store('pencil seats', seats.data, this.seats); this.asked = { seats: seats.count, paths: this.of!.count + rimCount, marks: 3 * squares, balls: near.length };
    const b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), t = (binding: number, x: GPUTexture) => ({ binding, resource: x.createView() }), s = { binding: 11, resource: this.linear }, group = (k: string, p: GPURenderPipeline, entries: () => GPUBindGroupEntry[]) => this.groups[k] ??= d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: entries() });
    run(enc, 'pencil shapes', this.passes.form); run(enc, 'pencil halo', this.passes.halo); run(enc, 'pencil shades', this.passes.tone); between?.(); if (what !== 'pencil') { run(enc, 'pencil colours', this.passes.pour); between?.(); }
    const r = enc.beginRenderPass({ label: 'pencil lead', colorAttachments: [{ view: this.lead!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }), draw = (k: 'hatch' | 'path' | 'mark', vertices: number, n: number, entries: () => GPUBindGroupEntry[], own = '') => { if (!n) return; r.setPipeline(pipes[k]); r.setBindGroup(0, group(k + own, pipes[k], entries)); r.draw(vertices, n); }, U0 = b(0, this.uniform);
    if (what !== 'colour') { draw('hatch', HATCH, seats.count, () => [U0, t(4, this.tones!), b(5, this.seats!), s, b(16, this.balls)]); draw('path', LINE, this.of!.count, () => [U0, t(4, this.tones!), b(6, this.paths!), s]); draw('path', LINE, rimCount, () => [U0, t(4, this.tones!), b(6, this.rims!), s], ' of balls'); draw('mark', HATCH, 3 * squares, () => [U0, b(7, things)]); } r.end(); between?.();
    const { sheet } = this.sheet(what).all, last = enc.beginRenderPass({ label: 'pencil sheet', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    const lead = () => [t(4, this.tones!), t(15, this.lead!)], colour = () => [t(10, key.near!), t(12, key.around!), t(14, this.amounts!)]; last.setPipeline(sheet); last.setBindGroup(0, group('sheet ' + what, sheet, () => [U0, t(8, this.paper), t(9, this.lattice), s, ...what === 'pencil' ? lead() : what === 'colour' ? colour() : [...lead(), ...colour()]])); last.draw(3); last.end();
  }
  private clear() { for (const m of this.made) m.destroy(); this.made = []; this.passes = { form: [], halo: [], tone: [], pour: [] }; this.groups = {}; this.last = undefined; }
  destroy() { this.clear(); this.paths?.destroy(); this.rims?.destroy(); this.balls.destroy(); this.seats?.destroy(); }
}
