/**
 * The drawn stage: takes the finished picture and puts the same scene on paper by hand (docs/drawn-modes.md). It is made when a drawn mode is first chosen.
 * Without one nothing here runs, and the picture goes straight to the canvas as before.
 */
import { spawn } from '../../../core/spawn';
import common from './common.wgsl?raw';
import cellsWgsl from './cells.wgsl?raw';
import marksWgsl from './marks.wgsl?raw';
import pageWgsl from './page.wgsl?raw';
import { cameraEye, cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../../core/camera/state';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { ProceduralGalaxyParams } from '../../../makers/galaxy/types';
import type { DrawnScene, Strand } from '../placement/anchors';
import { cellOf, penOf, standAt } from '../draw';
import { dryFor } from '../marks/dry';
import { Hand, type HandData } from '../placement/grow';
import { KeyPart, Softener } from '../key/pass';
import { BALL_FLOATS } from '../../worlds/ball-rows';
import { Pipes, compute, render, sheet } from '../pipes';
import { GROUPS, penRows, stampRows, type Rows, type Stamp } from '../lines/galaxy/placed';
import { FirstSky, type FirstSheets } from '../lines/galaxy/scene';
import { eyeOf, moved, type Eye } from '../lines/sky/marks';
import { firstDots } from '../lines/dots';
import { CAM } from '../lines/camera';
import type { PageAsk } from '../lines/page/index';
import { pageCamera } from '../lines/page/camera';
import type { PageRows, PageSetup, PageView } from '../page/paint-worker';
import { allRibbons, armLine, beadKey, beadRows, beads, hatchRows, limbsOf, linesOf, PAGE, ribbonRows, type Limbs } from '../marks/ribbon';
import { PencilPart, nearBalls, unitOf } from './pencil';
import { ThingsPart } from '../marks/things';
import { WashPart, lattice } from './wash';
import { OilPart, oilRecords, skyRecords } from './oil';
import { MODES, toothOf, type ModeId } from '../marks/paper';
import type { AnchorRequest } from '../page/worker';
import type { SvgJob } from '../page/export';

export interface DrawnSettings { mode: ModeId; /** With the scanned lines: the owner's whole drawings on top (engine/drawn/lines/galaxy/placed.ts): drawn arms in place of the strokes, a whole sketched galaxy, or an envelope round it. */ sketch?: 'arms' | 'whole' | 'envelope'; /** What crosses the lens while the picture is taken (engine/drawn/lines/sky/lens-marks.ts): the engine's own setting, handed on by the renderer. */ crossing?: 'trail' | 'cosmic' | 'ghost'; /** The deep field behind a galaxy, 0 to 1 (engine/drawn/lines/galaxy/scene.ts FirstSky): the engine's own setting, handed on by the renderer. */ field?: number; /** The first engine's own page of this scene (engine/drawn/lines/page/index.ts), handed on by the renderer: it is the whole picture then. */ page?: PageAsk; /** The scene that was opened while the drawing was on: its page is the first engine's for that scene. */ scene?: string; pen?: number; colour?: boolean; /** Three process inks slipped under the key ink, as the first engine printed them (engine/drawn/lines/galaxy/plates.ts). */ slip?: boolean; /** Share of the owner's own dots; the rest are grown from the learned hand. */ own?: number; wobble?: number; /** How dots are laid: as many as the light asks for, evenly; or a fixed number by chance, with the first engine's sizes and drawn stars (engine/drawn/lines/dots.ts). */ dots?: 'light' | 'first'; /** The arms' lines: the owner's own scanned strokes as the first engine laid them, the default of ink and chalk (ribbon.ts), or grown from the learned hand. */ lines?: 'grown' | 'scans'; /** Pencil and watercolour: one of the two alone, to judge it. */ only?: 'pencil' | 'colour' }
export const DRAWN = { pen: 1, own: .35, wobble: 1, anchors: 160000, layers: 256, stars: 160 } as const;
export const drawnShader = (file: 'cells' | 'marks' | 'page') => resolveWgslModule(file + '.wgsl', { 'common.wgsl': common, 'cells.wgsl': cellsWgsl, 'marks.wgsl': marksWgsl, 'page.wgsl': pageWgsl });
/** Sheets that a scene's own drawings come from. */
type Laid = Exclude<Stamp['sheet'], 'sparks' | 'pieces'>;
/** A page of the first engine, made in a worker, and the one that hangs now. */
interface Hung { key: string; worker: Worker; seen?: string; busy: boolean; next?: PageView & { key: string }; made?: { buffers: GPUBuffer[]; pens: [GPUBindGroup, number]; quads: [GPUBindGroup, number]; stamps: [GPUBindGroup, number][] } }
/** Nearer than this, in scale lengths, one is among the stars: its page was a picture from outside. */
const NEAR = 6;
const FLOATS = 48 + 60;

/** The uniform of common.wgsl. */
export function drawnUniform(camera: CameraState, s: DrawnSettings, w: number, h: number, anchors: number, rows: number, paper: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(FLOATS), r = cameraRotationMatrix(camera), f = cameraFrame(camera), eye = cameraEye(camera), m = MODES[s.mode], dry = dryFor(s.mode), dpr = Math.max(1, h / 1000), pen = (s.pen ?? DRAWN.pen) * penOf(h), cell = cellOf(penOf(h));
  out.set([r[0]!, r[1]!, r[2]!, .5 * w, r[3]!, r[4]!, r[5]!, .5 * h, r[6]!, r[7]!, r[8]!, f.shift, ...f.origin, cameraFocalPx(camera)]); out.set([w, h, cell, pen], 16);
  new Uint32Array(out.buffer).set([Math.ceil(w / cell) + 1, Math.ceil(h / cell) + 1, anchors, Number(s.colour ?? m.colour) + 2 * Number(linesOf(s.mode, s.lines) === 'scans') + 4 * Number(s.dots === 'first') + 8 * Number(!!s.slip)], 20);
  out.set([Math.max(.5, Math.hypot(...eye)), s.own ?? (s.dots === 'first' ? 1 : DRAWN.own), camera.nearClip ?? .012, rows, ...m.ink, dry?.tooth ?? 0, ...m.field, Number(m.blend === 'soft-light'), m.grain, m.vignette, paper / (512 * dpr), s.wobble ?? DRAWN.wobble, dry?.most ?? 1, dry?.dust ?? 0, (dry?.rub ?? 0) * penOf(h), dry?.soft ?? 1, dry?.press ?? 1, Math.min(w, h) / 560 * (s.pen ?? DRAWN.pen), s.mode === 'pencil' ? 2 : 1, unitOf(w, h, s.pen)], 24); m.inks.forEach((c, i) => out.set(c, 48 + 4 * i)); return out;
}

/** The pen's lines as pieces the card can place: weight and sidestep along them come from the hand, in line widths. */
export function lineRows(scene: DrawnScene, hand: Hand, scale: number): Float32Array<ArrayBuffer> {
  const out: number[] = []; for (const s of scene.strands) { const n = s.at.length / 3, at = (i: number) => { const j = 3 * Math.min(n - 1, Math.max(0, i)); return [s.at[j]!, s.at[j + 1]!, s.at[j + 2]!]; }, flat: number[] = [0, 0]; let run = 0; for (let i = 1; i < n; i++) { const a = at(i - 1), b = at(i); run += scale * Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!); flat.push(run, 0); }
    const h = hand.stroke(flat, 2.2 * s.weight, s.id), wide = 2.2 * s.weight; for (let i = 0; i + 1 < n; i++) out.push(...at(i), h.w[i]! / wide, ...at(i + 1), h.w[i + 1]! / wide, ...at(i - 1), s.order, ...at(i + 2), s.weight, h.y[i]! / wide, h.y[i + 1]! / wide, 1, 0, 0, 0, 0, 0); }
  return Float32Array.from(out);
}
/** Ribbons for the side of the stick: 24 numbers a piece, as for lines; the last four are the stroke's middle, and whether it is the disc's glow. */
export function sideRows(list: Strand[]): Float32Array<ArrayBuffer> {
  const n = list.reduce((s, b) => s + b.at.length / 3 - 1, 0), out = new Float32Array(new ArrayBuffer(96 * n)), u = new Uint32Array(out.buffer); let o = 0;
  for (const s of list) { const m = s.at.length / 3, at = (i: number) => { const j = 3 * Math.min(m - 1, Math.max(0, i)); return s.at.subarray(j, j + 3); }, wide = (i: number) => .72 + .28 * Math.min(1, 8 * Math.min(i, m - 1 - i) / (m - 1)); for (let i = 0; i + 1 < m; i++) { out.set([...at(i), wide(i), ...at(i + 1), wide(i + 1), ...at(i - 1), s.order, ...at(i + 2), s.weight, i / (m - 1), (i + 1) / (m - 1), 0, s.lane ? .34 : .42, ...at(m >> 1), Number(s.lane)], o); u[o + 18] = s.id; o += 24; } } return out;
}
/** Rows of grown dots, small to large; the first ones also say how much of its cell each of the owner's dots fills. */
export function blotRows(data: HandData, fill: number[]): Float32Array<ArrayBuffer> { const d = [...data.dots].sort((a, b) => a.size - b.size), n = Math.max(d.length, fill.length), out = new Float32Array(16 * n + 12); for (let i = 0; i < n; i++) { const r = d[Math.min(i, d.length - 1)]!; out.set([...r.waves.flat(), r.mean, 0, r.size, fill[i] ?? 1], 16 * i); } for (let i = 0; i < 12; i++) out[16 * n + i] = d.reduce((s, r) => s + r.waves[i >> 1]![i & 1]!, 0) / d.length; return out; }

async function picture(url: string): Promise<ImageData> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(b, 0, 0); return c.getImageData(0, 0, b.width, b.height); }

/** IEEE half to number. */
export function halfToFloat(h: number): number { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return e === 0 ? s * m * 2 ** -24 : e === 31 ? m ? NaN : s * Infinity : s * (1 + m / 1024) * 2 ** (e - 15); }
interface SheetMeta { w: number; h: number; cols: number; n: number }
const sheetOf = (s: DrawnSettings) => s.mode === 'graphite' ? 'pencil' as const : s.only ?? 'both';

export class DrawnStage {
  private readonly uniform: GPUBuffer; private marks?: ReturnType<DrawnStage['makeMarks']>; private format?: GPUTextureFormat; private making = false;
  private readonly linear: GPUSampler; private seen?: GPUTexture; private ink?: GPUTexture; private cells: GPUBuffer[] = []; private anchors?: GPUBuffer; private lines?: GPUBuffer; private blots?: GPUBuffer; private art?: { dots: GPUTexture; stars: GPUTexture; paper: GPUTexture; strokes?: GPUTexture; pieces?: GPUTexture; stamps?: Record<Exclude<Stamp['sheet'], 'pieces'>, GPUTexture>; sheets: FirstSheets; fill: number[]; hand: HandData; count: [number, number] };
  private groups?: { cells: GPUBindGroup[]; dot: GPUBindGroup; line: GPUBindGroup; first?: { ribbon: GPUBindGroup; hatch: GPUBindGroup; pen: GPUBindGroup; stamp: Record<Laid, GPUBindGroup> }; page: GPUBindGroup }; private oil?: OilPart; private wash?: WashPart; private pencil?: PencilPart; private things?: ThingsPart; private lattice?: GPUTexture; private softener?: Softener; private keyed?: KeyPart; private fetching = false; private noStrokes = false; private laid?: GPUBuffer; private laidCount = 0; private limbs?: Limbs; private params?: ProceduralGalaxyParams; private sky?: FirstSky; private hung?: Hung; /** What the last page was drawn with: the renderer hands on more than a visitor sets. */ private last?: DrawnSettings; private behind?: { key: string; eye: Eye; far: boolean; from: string; buffers: GPUBuffer[]; pens: [GPUBindGroup, number]; dots: [GPUBindGroup, number]; knots: [GPUBindGroup, number] }; private armRows = 0; private heartRows = 0; private pens?: { buffer: GPUBuffer; from: number[] }; private stamps?: Record<Laid, { buffer: GPUBuffer; from: number[] }>; private hatch?: GPUBuffer; private hatchCount = 0; private bead?: { buffer: GPUBuffer; group: GPUBindGroup; count: number; key: string }; private heart = 0; private bands?: GPUBuffer; private bandCount = 0; private bandGroup?: GPUBindGroup; private scene?: DrawnScene; private worker?: Worker; private key = ''; private asked = ''; private count = 0; private segments = 0; private rows = 0; private gone = false; private failed = false;

  constructor(private readonly device: GPUDevice, private readonly base: string) {
    this.uniform = device.createBuffer({ label: 'drawn', size: 4 * FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.linear = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
    this.load().catch(e => { this.failed = true; console.warn('Drawn modes: drawings failed to load.', e); });
  }

  /** Pipelines of the modes made of marks: ink, chalk, coloured pencil and their kin. Oil, washes and pencil illustrations have their own. */
  private makeMarks(format: GPUTextureFormat) {
    const device = this.device, mod = (f: 'cells' | 'marks' | 'page') => device.createShaderModule({ code: drawnShader(f), label: 'drawn ' + f }), c = mod('cells'), m = mod('marks'), pipe = (entryPoint: string) => compute(device, c, 'drawn ' + entryPoint, entryPoint);
    const draw = (vs: string, fs: string, op: GPUBlendOperation) => { const part: GPUBlendComponent = op === 'max' ? { operation: 'max', srcFactor: 'one', dstFactor: 'one' } : { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, label = 'drawn ' + vs; return render(device, label, { label, layout: 'auto', vertex: { module: m, entryPoint: vs }, fragment: { module: m, entryPoint: fs, targets: [{ format: 'rgba16float', blend: { color: part, alpha: part } }] }, primitive: { topology: 'triangle-strip' } }); };
    return new Pipes({ wanted: pipe('wanted'), offered: pipe('offered'), cutoff: pipe('cutoff'), line: draw('vs_line', 'fs_line', 'max'), ribbon: draw('vs_ribbon', 'fs_ribbon', 'max'), quad: draw('vs_quad', 'fs_ribbon', 'add'), bead: draw('vs_bead', 'fs_bead', 'add'), hatch: draw('vs_hatch', 'fs_line', 'max'), pen: draw('vs_pen', 'fs_pen', 'max'), stamp: draw('vs_stamp', 'fs_stamp', 'add'), dot: draw('vs_dot', 'fs_dot', 'add'), band: draw('vs_band', 'fs_band', 'add'), page: sheet(device, mod('page'), 'drawn page', 'vs', 'fs', format) });
  }
  /** Whether all that this mode draws with is here. Asks for what is not; nothing is made for the other modes. */
  ready(s: DrawnSettings, format: GPUTextureFormat): boolean {
    const d = this.device, art = this.art, scene = this.scene; this.making = false; if (!art || !scene || this.failed) return false;
    if (this.format !== format) { this.format = format; this.dropSky(); this.dropPage(); this.bead?.buffer.destroy(); this.bead = undefined; this.oil?.destroy(); this.wash?.destroy(); this.pencil?.destroy(); this.oil = this.wash = this.pencil = this.marks = undefined; this.groups = undefined; }
    const soft = this.softener ??= new Softener(d), need: Pipes<any>[] = [soft.pipes, (this.keyed ??= new KeyPart(d, soft)).pipes], small = () => need.push((this.things ??= new ThingsPart(d, this.uniform)).pipes);
    if (s.mode === 'oil') { if (!this.oil) { this.oil = new OilPart(d, this.uniform, format); this.oil.take(scene.oil ?? oilRecords(scene.anchors)); } need.push(this.oil.pipes); small(); }
    else if (s.mode === 'watercolour') need.push((this.wash ??= new WashPart(d, this.uniform, art.paper, this.cube, soft, format)).pipes);
    else if (s.mode === 'graphite' || s.mode === 'wash') { if (!this.pencil) { this.pencil = new PencilPart(d, this.uniform, art.paper, this.cube, soft, format); this.pencil.take(scene.pencil!); } need.push(this.pencil.pipes, this.pencil.sheet(sheetOf(s))); small(); }
    else need.push(this.marks ??= this.makeMarks(format));
    const scans = linesOf(s.mode, s.lines) === 'scans' && !art.strokes && !this.noStrokes; if (scans && !this.fetching) { this.fetching = true; this.loadStrokes().catch(e => { this.noStrokes = true; console.warn('Drawn modes: the scanned strokes failed to load; the grown lines stay.', e); }); }
    const ok = need.every(p => p.ready); this.making = (!ok || scans) && !need.some(p => p.failed !== undefined); return ok;
  }

  /** A sheet of drawings, one a layer, with smaller copies. */
  private array(img: ImageData, m: SheetMeta, most: number, deep = Math.floor(Math.log2(Math.min(m.w, m.h)))) { const n = Math.min(m.n, most), levels = deep, t = this.device.createTexture({ label: 'drawn marks', size: [m.w, m.h, n], format: 'r8unorm', mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      for (let i = 0; i < n; i++) { let w = m.w, h = m.h, a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = img.data[4 * ((Math.floor(i / m.cols) * h + y) * img.width + i % m.cols * w + x)]!; for (let l = 0; l < levels; l++) { this.device.queue.writeTexture({ texture: t, mipLevel: l, origin: [0, 0, i] }, a, { bytesPerRow: w }, [w, h, 1]); const W = w >> 1, H = h >> 1, b = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = 2 * y * w + 2 * x; b[y * W + x] = (a[o]! + a[o + 1]! + a[o + w]! + a[o + w + 1]! + 2) >> 2; } a = b; w = W; h = H; } } return [t, n] as const;
  }
  private dropPlaced() { this.pens?.buffer.destroy(); if (this.stamps) for (const q of Object.values(this.stamps)) q.buffer.destroy(); }
  /** The owner's long strokes and their beads are fetched when they are first asked for. */
  private async loadStrokes() {
    const at = `${this.base}drawn/`, [img, beads, dots, knots, cores, sparks] = await Promise.all(['strokes', 'pieces', 'dots', 'knots', 'cores', 'sparks'].map(n => picture(`${at}${n}.png`))) as [ImageData, ImageData, ImageData, ImageData, ImageData, ImageData]; if (this.gone) return; const a = this.art!, m = a.sheets.strokes; a.strokes = this.array(img, { w: m.w, h: m.h, cols: 1, n: m.kind.length }, m.kind.length)[0];
    const whole = (p: ImageData) => this.array(p, { w: p.width, h: p.height, cols: 1, n: 1 }, 1, 5)[0]; a.pieces = whole(beads); a.stamps = { dots: whole(dots), knots: whole(knots), cores: whole(cores), sparks: whole(sparks) }; this.groups = undefined;
  }
  /** The deep field in this view. It stays as long as nothing of it has moved by half a pixel; near by, where things pass, as long as the eye stands still. */
  private skyIn(u: Float32Array, w: number, h: number, field: number) {
    const p = this.params!, a = this.art!; if (this.sky?.key !== FirstSky.keyOf(p, field)) this.sky = new FirstSky(p, field, a.sheets, a.fill); const key = [this.sky.key, w, h].join(), eye = eyeOf(u.slice(), w, h, u[24]!); if (this.behind?.key === key && (u[24]! > CAM && this.behind.far ? moved(eye, this.behind.eye) < .5 : this.behind.from === u.subarray(0, 16).join())) return this.behind;
    const seen = this.sky.view(eye), all = this.marks!.all, buffers: GPUBuffer[] = [], group = (p: GPURenderPipeline, label: string, q: Rows, sheet?: GPUTexture): [GPUBindGroup, number] => { const b = this.buffer(label, q.rows); buffers.push(b); return this.rowGroup(p, b, q.rows.length / 24, sheet); };
    this.dropSky(); return this.behind = { key, eye, far: u[24]! > CAM, from: u.subarray(0, 16).join(), buffers, pens: group(all.pen, 'drawn sky pens', penRows(seen)), dots: group(all.stamp, 'drawn sky dots', stampRows(seen, 'dots', 64, 32, a.fill), a.stamps!.dots), knots: group(all.stamp, 'drawn sky blobs', stampRows(seen, 'knots', 48, 16), a.stamps!.knots) };
  }
  /** The first engine's page for this turn of the eye. It is drawn off the page's thread; until the next one is there the last one hangs where it was. */
  private pageIn(ask: PageAsk, u: Float32Array, w: number, h: number) {
    const a = this.art!, time = ask.P.mTime, key = JSON.stringify({ ...ask, P: { ...ask.P, mTime: 0 } }), far = u[24]!, { cam, spare } = pageCamera(u, w, h, far), seen = [cam.incl.toFixed(1), cam.az.toFixed(1), cam.pa.toFixed(1), Math.round(50 * Math.log(cam.zoom)), time.toFixed(3), ...spare.map(Math.round)].join(), view = { cam, spare, far, time };
    const go = (l: Hung, setup?: PageSetup) => { l.busy = true; const { key: at, ...ask } = l.next!; l.worker.postMessage({ setup, ...ask }); l.seen = at; l.next = undefined; };
    if (this.hung?.key !== key) { this.dropPage(); const l: Hung = this.hung = { key, busy: true, next: { key: seen, ...view }, worker: spawn('drawn page', () => new Worker(new URL('../page/paint-worker.ts', import.meta.url), { type: 'module' }), () => { l.busy = false; l.next = undefined; l.worker.terminate(); }) };
      l.worker.onmessage = ({ data }: MessageEvent<PageRows>) => { if (this.hung !== l) return; l.busy = false; for (const b of l.made?.buffers ?? []) b.destroy(); const all = this.marks?.all, s = this.art!.stamps, strokes = this.art!.strokes; if (!all || !s || !strokes) { l.made = undefined; l.seen = undefined; return; } const buffers: GPUBuffer[] = [], group = (q: GPURenderPipeline, label: string, rows: Float32Array<ArrayBuffer>, sheet?: GPUTexture, at = 10) => { const b = this.buffer(label, rows); buffers.push(b); return this.rowGroup(q, b, rows.length / 24, sheet, at); }, sheets = { ...s, pieces: this.art!.pieces! };
        l.made = { buffers, pens: group(all.pen, 'drawn page pens', data.pens), quads: group(all.quad, 'drawn page strokes', data.quads, strokes, 9), stamps: (['cores', 'pieces', 'dots', 'knots', 'sparks'] as const).map(k => group(all.stamp, 'drawn page ' + k, data.stamps[k], sheets[k])) }; if (l.next) go(l); };
      go(l, { ask, sheets: a.sheets, fill: a.fill, base: typeof location === 'undefined' ? this.base : new URL(this.base, location.href).href }); }
    else if (this.hung.seen !== seen) { this.hung.next = { key: seen, ...view }; if (!this.hung.busy) go(this.hung); }
    return this.hung!.made;
  }
  private rowGroup(p: GPURenderPipeline, b: GPUBuffer, n: number, sheet?: GPUTexture, at = 10): [GPUBindGroup, number] { return [this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 7, resource: { buffer: b } }, ...(sheet ? [{ binding: at, resource: sheet.createView(at === 9 ? { dimension: '2d-array' } : {}) }, { binding: 6, resource: this.linear }] : [])] }), n]; }
  private dropPage() { this.hung?.worker.terminate(); for (const b of this.hung?.made?.buffers ?? []) b.destroy(); this.hung = undefined; }
  private dropSky() { for (const b of this.behind?.buffers ?? []) b.destroy(); this.behind = undefined; }
  /** Beads as many as fit at this distance; laid anew only when a row repeats more or less often. */
  private beaded(unitOnPage: number, arms: boolean) {
    const { strokes } = this.art!.sheets, list = allRibbons(this.scene!.first!, arms), key = arms + beadKey(list, strokes, unitOnPage); if (this.bead?.key === key) return this.bead; const rows = beadRows(beads(list, strokes, unitOnPage)), buffer = this.buffer('drawn beads', rows), p = this.marks!.all.bead; this.bead?.buffer.destroy();
    return this.bead = { key, buffer, count: rows.length / 24, group: this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 6, resource: this.linear }, { binding: 7, resource: { buffer } }, { binding: 10, resource: this.art!.pieces!.createView() }] }) };
  }
  private async load() {
    const at = `${this.base}drawn/`, meta = async (n: string) => (await fetch(at + n + '.json')).json(), [dots, stars, paper, dm, sm, lm, pens, cores, sketches, hand] = await Promise.all([picture(at + 'dots.png'), picture(at + 'stars.png'), picture(at + 'paper.png'), meta('dots'), meta('stars'), meta('strokes'), meta('penlines'), meta('cores'), meta('sketches'), meta('hand') as Promise<HandData>]); if (this.gone) return;
    const array = (img: ImageData, m: SheetMeta, most: number) => this.array(img, m, most);
    const [dt, dn] = array(dots, dm, DRAWN.layers), [st, sn] = array(stars, sm, DRAWN.stars), tooth = toothOf(paper.width, 3); for (let i = 0; i < tooth.length; i++) paper.data[4 * i + 3] = Math.round(255 * tooth[i]!);
    const pt = this.device.createTexture({ label: 'drawn paper', size: [paper.width, paper.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); this.device.queue.writeTexture({ texture: pt }, paper.data, { bytesPerRow: 4 * paper.width }, [paper.width, paper.height]);
    this.art = { dots: dt, stars: st, paper: pt, sheets: { strokes: lm, penlines: pens, cores, sketches, dots: firstDots(dm as unknown as { src: string[]; size: number[] }) }, fill: (dm.extent as number[]).slice(0, dn).map((e, i) => Math.min(1, e * 4 * (dm.scale[i] ?? 1) / dm.w)), hand, count: [dn, sn] }; const rows = blotRows(hand, this.art.fill); this.rows = hand.dots.length; this.blots = this.buffer('drawn hand', rows); this.groups = undefined;
  }
  private buffer(label: string, data: Float32Array<ArrayBuffer>) { const b = this.device.createBuffer({ label, size: Math.max(96, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, data); return b; }

  /** Still making something it needs: draw again soon. */
  get waiting() { return !this.gone && !this.failed && (!this.art || this.asked !== this.key || this.making || !!this.hung?.busy); }
  /** Asks for this galaxy's anchors if they are not here. True when there is something to draw with; an old galaxy's marks serve until the new ones come. */
  prepare(key: string, params: ProceduralGalaxyParams, s: DrawnSettings, format: GPUTextureFormat): boolean { this.params = params; this.want(key, params); return this.ready(s, format); }
  private want(key: string, params: ProceduralGalaxyParams) {
    if (key === this.asked || !this.art) return; this.asked = key; this.worker?.terminate(); const w: Worker = this.worker = spawn('drawn anchors', () => new Worker(new URL('../page/worker.ts', import.meta.url), { type: 'module' }), () => { this.failed = true; w.terminate(); });
    w.onmessage = ({ data }: MessageEvent<{ key: string; scene: DrawnScene }>) => { if (data.key !== this.asked || this.gone) return; w.terminate(); this.worker = undefined; this.take(data.key, data.scene); };
    w.postMessage({ key, params: structuredClone(params), count: DRAWN.anchors, dots: this.art.count[0], stars: this.art.count[1], sheets: this.art.sheets } satisfies AnchorRequest);
  }
  /** Anchors onto the card. */
  take(key: string, scene: DrawnScene) {
    const a = scene.anchors, f = new Float32Array(new ArrayBuffer(32 * Math.max(1, a.n))), u = new Uint32Array(f.buffer); for (let i = 0; i < a.n; i++) { f.set([a.x[i]!, a.y[i]!, a.z[i]!, a.stands?.[i] ? -1 - standAt(a.id[i]!) : a.rank[i]!], 8 * i); u.set([a.id[i]!, (a.heat[i]! & 15) | (a.big[i] ? 16 : 0) | (scene.back?.[i] ? 32 : 0) | scene.face[i]! << 8 | scene.star[i]! << 18], 8 * i + 4); if (scene.laid) f.set(scene.laid.subarray(2 * i, 2 * i + 2), 8 * i + 6); }
    const l = lineRows(scene, new Hand(this.art!.hand), 160); this.anchors?.destroy(); this.lines?.destroy(); this.anchors = this.buffer('drawn anchors', f); this.lines = this.buffer('drawn lines', l); this.count = a.n; this.scene = scene; this.oil?.take(scene.oil ?? oilRecords(scene.anchors)); if (this.pencil && scene.pencil) this.pencil.take(scene.pencil); this.segments = l.length / 24; this.heart = scene.strands.reduce((n, s) => n + (s.mass ? 0 : s.at.length / 3 - 1), 0); this.heartRows = scene.strands.reduce((n, s) => n + (s.heart ? s.at.length / 3 - 1 : 0), 0); this.laid?.destroy(); this.hatch?.destroy(); this.bead?.buffer.destroy(); this.bead = undefined; const { strokes, penlines } = this.art!.sheets, r = ribbonRows(scene.first ? allRibbons(scene.first) : [], strokes), t = hatchRows(scene.first ? scene.first.hatches : [], penlines); this.laid = this.buffer('drawn ribbons', r); this.laidCount = r.length / 24; this.limbs = scene.first && limbsOf(allRibbons(scene.first), strokes, r); this.armRows = ribbonRows(scene.first?.ribbons.filter(armLine) ?? [], strokes).length / 24; this.dropPlaced(); const P = scene.first?.placed ?? { pens: [], stamps: [] }, up = (label: string, q: Rows) => ({ buffer: this.buffer(label, q.rows), from: q.from }); this.pens = up('drawn pens', penRows(P)); this.stamps = { dots: up('drawn sketch dots', stampRows(P, 'dots', 64, 32, this.art!.fill)), knots: up('drawn sketch blobs', stampRows(P, 'knots', 48, 16)), cores: up('drawn cores', stampRows(P, 'cores', 128, 9)) }; this.hatch = this.buffer('drawn hatches', t); this.hatchCount = t.length / 24; const b = sideRows(scene.sides); this.bands?.destroy(); this.bands = this.buffer('drawn sides', b); this.bandCount = b.length / 24; this.bandGroup = undefined; this.key = key; this.groups = undefined;
  }

  /** Where the picture goes instead of the canvas. */
  picture(w: number, h: number, format: GPUTextureFormat): GPUTextureView {
    if (this.seen?.width !== w || this.seen.height !== h || this.seen.format !== format) { this.seen?.destroy(); this.ink?.destroy(); const make = (label: string, f: GPUTextureFormat) => this.device.createTexture({ label, size: [w, h], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC }); this.seen = make('drawn picture', format); this.ink = make('drawn ink', 'rgba16float'); this.groups = undefined; this.bandGroup = undefined; }
    return this.seen!.createView();
  }

  /** The picture keyed for paper (key.wgsl): every medium works from it. */
  private forPaint(enc: GPUCommandEncoder, between?: () => void) { const key = this.keyed!.encode(enc, this.seen!); between?.(); return key; }
  private small(enc: GPUCommandEncoder, seen: GPUTexture, unitPx: number) { const t = this.things!; return [t.encode(enc, seen, unitPx), t.count] as const; }
  private get cube() { return this.lattice ??= lattice(this.device); }

  private bind(cells: number, seen: GPUTexture) {
    if (this.groups) return; const d = this.device, a = this.art!, b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), t = (binding: number, x: GPUTexture, dimension?: GPUTextureViewDimension) => ({ binding, resource: x.createView(dimension && { dimension }) }); for (const c of this.cells) c.destroy(); this.cells = [0, 1, 2].map(i => d.createBuffer({ label: 'drawn cells ' + i, size: 4 * cells, usage: GPUBufferUsage.STORAGE }));
    const g = (p: GPUComputePipeline | GPURenderPipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }), [want, have, cut] = this.cells as [GPUBuffer, GPUBuffer, GPUBuffer], u = b(0, this.uniform), pipes = this.marks!.all;
    this.groups = { cells: [g(pipes.wanted, [u, t(1, seen), b(3, want), b(4, have)]), g(pipes.offered, [u, b(2, this.anchors!), b(4, have)]), g(pipes.cutoff, [u, b(3, want), b(4, have), b(5, cut)])], dot: g(pipes.dot, [u, b(1, this.anchors!), b(2, cut), b(3, this.blots!), t(4, a.dots, '2d-array'), t(5, a.stars, '2d-array'), t(8, seen), { binding: 6, resource: this.linear }]), line: g(pipes.line, [u, b(2, cut), b(7, this.lines!)]), ...(a.strokes && a.pieces && a.stamps && { first: { ribbon: g(pipes.ribbon, [u, b(7, this.laid!), t(9, a.strokes, '2d-array'), { binding: 6, resource: this.linear }]), hatch: g(pipes.hatch, [u, b(7, this.hatch!)]), pen: g(pipes.pen, [u, b(7, this.pens!.buffer)]), stamp: Object.fromEntries((['dots', 'knots', 'cores'] as const).map(k => [k, g(pipes.stamp, [u, b(7, this.stamps![k].buffer), t(10, a.stamps![k]), { binding: 6, resource: this.linear }])])) as Record<Laid, GPUBindGroup> } }), page: g(pipes.page, [u, t(1, this.ink!), t(2, a.paper)]) };
  }

  /** Reads the picture, puts the marks down and lays them on paper into `target`. Only after `prepare` said yes to these settings and `picture` was drawn into. */
  encode(enc: GPUCommandEncoder, target: GPUTextureView, camera: CameraState, s: DrawnSettings, more: { /** Spheres near by: the body pass's table (engine/body/frame.ts). */ balls?: Float32Array; /** Submits what is encoded so far, while a frame's passes go one by one. */ between?: () => void } = {}): void {
    const d = this.device, art = this.art!, w = this.seen!.width, h = this.seen!.height;
    this.last = s; const u = drawnUniform(camera, s, w, h, this.count, this.rows, art.paper.width), n = new Uint32Array(u.buffer, 80, 3), nx = n[0]!, ny = n[1]!; d.queue.writeBuffer(this.uniform, 0, u);
    const edges = this.limbs?.seen([u[8]!, u[9]!, u[10]!]); if (edges) d.queue.writeBuffer(this.laid!, edges.at, edges.rows);
    if (s.mode === 'oil') { this.oil!.encode(enc, this.forPaint(enc, more.between), target, nx, ny, skyRecords([...u.subarray(0, 3), ...u.subarray(4, 7), ...u.subarray(8, 11)], u[15]!, u[3]!, u[7]!, w, h, u[45]!), ...this.small(enc, this.keyed!.out!, u[45]!), more.between); return; }
    if (s.mode === 'watercolour') { const seen = this.forPaint(enc, more.between); this.wash!.encode(enc, seen, target, more.between); return; }
    if (s.mode === 'graphite' || s.mode === 'wash') { const seen = this.forPaint(enc, more.between), [things, squares] = this.small(enc, seen, u[45]!); more.between?.(); this.pencil!.encode(enc, seen, this.keyed!, things, squares, u, u[47]!, target, sheetOf(s), nearBalls(more.balls, BALL_FLOATS, u, h), more.between); return; }
    const seen = this.forPaint(enc, more.between); this.bind(nx * ny, seen); const stick = !!dryFor(s.mode) && this.bandCount > 0, pipes = this.marks!.all;
    if (stick) this.bandGroup ??= d.createBindGroup({ layout: pipes.band.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 7, resource: { buffer: this.bands! } }, { binding: 8, resource: seen.createView() }] }); const g = this.groups!, c = enc.beginComputePass({ label: 'drawn cells' });
    [pipes.wanted, pipes.offered, pipes.cutoff].forEach((p, i) => { c.setPipeline(p); c.setBindGroup(0, g.cells[i]!); if (i === 1) c.dispatchWorkgroups(Math.ceil(this.count / 64)); else c.dispatchWorkgroups(Math.ceil(nx / 8), Math.ceil(ny / 8)); }); c.end();
    const m = enc.beginRenderPass({ label: 'drawn marks', colorAttachments: [{ view: this.ink!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); const theirs = !!s.page && linesOf(s.mode, s.lines) === 'scans' && !!this.scene!.first && !more.balls?.length && (s.page.P.lensOn > 0 || u[24]! > NEAR), alone = theirs && !!art.strokes && !!art.stamps ? this.pageIn(s.page!, u, w, h) : undefined, quiet = !!alone || theirs && !!this.hung?.busy; if (!theirs) this.dropPage(); if (stick && !quiet) { m.setPipeline(pipes.band); m.setBindGroup(0, this.bandGroup!); m.draw(4, this.bandCount); } const first = linesOf(s.mode, s.lines) === 'scans' && this.scene!.first ? g.first : undefined, scans = !!first, cored = scans && this.stamps!.cores.from[1]! > 0, from = scans ? this.heart + (cored ? this.heartRows : 0) : 0; const put = (p: GPURenderPipeline, group: GPUBindGroup, n: number, at = 0) => { if (n > 0) { m.setPipeline(p); m.setBindGroup(0, group); m.draw(4, n, 0, at); } }, extra = [s.sketch, s.crossing].flatMap(q => q ? [GROUPS.indexOf(q)] : []), placed = (p: GPURenderPipeline, group: GPUBindGroup, from: number[]) => { put(p, group, from[1]!); for (const e of extra) put(p, group, from[e + 1]! - from[e]!, from[e]!); }, skip = s.sketch === 'arms' ? this.armRows : 0; if (alone) { put(pipes.stamp, ...alone.stamps[0]!); put(pipes.quad, ...alone.quads); put(pipes.pen, ...alone.pens); for (const q of alone.stamps.slice(1)) put(pipes.stamp, ...q); } if (!quiet && first) { const sky = s.field && !more.balls?.length ? this.skyIn(u, w, h, s.field) : undefined; if (sky) { put(pipes.pen, ...sky.pens); put(pipes.stamp, ...sky.knots); put(pipes.stamp, ...sky.dots); } placed(pipes.stamp, first.stamp.cores, this.stamps!.cores.from); placed(pipes.pen, first.pen, this.pens!.from); placed(pipes.stamp, first.stamp.knots, this.stamps!.knots.from); placed(pipes.stamp, first.stamp.dots, this.stamps!.dots.from); put(pipes.hatch, first.hatch, this.hatchCount); put(pipes.ribbon, first.ribbon, this.laidCount - skip, skip); const b = this.beaded(u[15]! / u[24]! / (560 * u[45]! / PAGE), !skip); put(pipes.bead, b.group, b.count); } if (!quiet && this.segments > from) { m.setPipeline(pipes.line); m.setBindGroup(0, g.line); m.draw(4, this.segments - from, 0, from); } if (!quiet) { m.setPipeline(pipes.dot); m.setBindGroup(0, g.dot); m.draw(4, this.count); } m.end(); more.between?.();
    const p = enc.beginRenderPass({ label: 'drawn page', colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(pipes.page); p.setBindGroup(0, g.page); p.draw(3); p.end();
  }
  /** Four values a pixel of a texture of half floats. */
  private async halves(t: GPUTexture): Promise<Uint16Array> {
    const row = Math.ceil(8 * t.width / 256) * 256, b = this.device.createBuffer({ label: 'drawn read', size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = this.device.createCommandEncoder({ label: 'drawn read' }); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); this.device.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ); const from = new Uint16Array(b.getMappedRange()), out = new Uint16Array(4 * t.width * t.height); for (let y = 0; y < t.height; y++) out.set(from.subarray(y * row / 2, y * row / 2 + 4 * t.width), 4 * t.width * y); b.unmap(); b.destroy(); return out;
  }
  /** The ink of the last page, without its paper: premultiplied, 8 bits. For a moving drawing (export.ts gifFile). */
  async inkPixels(): Promise<Uint8ClampedArray> { const half = await this.halves(this.ink!); return Uint8ClampedArray.from(half, v => 255 * halfToFloat(v)); }
  /** What an SVG of the last page is made from (export.ts svgFile). */
  async svgJob(params: ProceduralGalaxyParams, camera: CameraState, settings: DrawnSettings): Promise<SvgJob> {
    const t = this.keyed!.out!, half = await this.halves(t), a = this.art!, light = new Float32Array(t.width * t.height); for (let i = 0; i < light.length; i++) light[i] = Math.min(1, Math.max(0, (.2126 * halfToFloat(half[4 * i]!) + .7152 * halfToFloat(half[4 * i + 1]!) + .0722 * halfToFloat(half[4 * i + 2]!) - .036) / .964));
    return { params: structuredClone(params), camera: structuredClone(camera), settings: { ...this.last, ...settings }, w: t.width, h: t.height, light, sheets: a.sheets, hand: a.hand, fill: a.fill, count: a.count };
  }
  destroy() { this.gone = true; this.oil?.destroy(); this.pencil?.destroy(); this.things?.destroy(); this.lattice?.destroy(); this.wash?.destroy(); this.keyed?.destroy(); this.bands?.destroy(); this.laid?.destroy(); this.hatch?.destroy(); this.bead?.buffer.destroy(); this.dropPlaced(); this.dropSky(); this.dropPage(); this.worker?.terminate(); for (const r of [this.uniform, this.seen, this.ink, this.anchors, this.lines, this.blots, this.art?.dots, this.art?.stars, this.art?.paper, this.art?.strokes, this.art?.pieces, ...Object.values(this.art?.stamps ?? {}), ...this.cells]) r?.destroy(); }
}
