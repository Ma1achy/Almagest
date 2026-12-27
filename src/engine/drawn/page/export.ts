/**
 * A drawing as a file: SVG for pen plotters and GIF, both by the first engine's own makers (engine/drawn/lines/page/svg.ts, engine/drawn/lines/page/gif.ts, engine/drawn/lines/page/record.ts). The SVG is told from the marks themselves, not
 * traced from a picture: the processor's twin draws the page once and every mark is written down instead of being inked. One layer a pen: dots, stars, arm strokes, dust, core.
 */
import { projectPoint3DToScreen, cameraEye, type CameraState } from '../../../core/camera/state';
import { spawn } from '../../../core/spawn';
import type { ProceduralGalaxyParams } from '../../../makers/galaxy/types';
import type { DrawnScene } from '../placement/anchors';
import { drawPoints, penOf, type Drawings } from '../draw';
import { recordGif, encodeInWorker, type GifEncoder } from '../lines/page/record';
import type { Rgb as Rgb8 } from '../lines/page/gif';
import { CAPSULE_WORDS, RIBBON_SEG_WORDS, buildSvg, type ExportLayer, type Instance, type SvgResult } from '../lines/page/svg';
import { Hand, type Blot, type HandData } from '../placement/grow';
import { setHand, type Stroke } from '../hand';
import { InkPage, type Rgb, type Sheet } from './index';
import { MODES } from '../marks/paper';
import { DRAWN, drawnUniform, type DrawnSettings } from '../paint/stage';
import { FirstSky, type FirstSheets } from '../lines/galaxy/scene';
import { eyeOf } from '../lines/sky/marks';
import { pageCamera } from '../lines/page/camera';
import { PagePicture } from '../lines/page/picture';

/** All that an SVG is made from, ready to be sent to a worker. `light`: the keyed picture's light, one value a pixel. */
export interface SvgJob { params: ProceduralGalaxyParams; camera: CameraState; settings: DrawnSettings; w: number; h: number; light: Float32Array; sheets: FirstSheets; hand: HandData; fill: number[]; count: [number, number] }

/** A page that writes marks down in units of a plate of 800 and inks nothing. */
class Recorder extends InkPage {
  readonly dots: Instance[] = []; readonly stars: Instance[] = []; readonly beads: Instance[] = []; readonly knots: Instance[] = []; readonly cores: Instance[] = []; readonly pens: Record<InkPage['what'], number[]> = { arms: [], dust: [], cores: [], drawings: [] }; readonly segs: number[] = []; readonly rows: number[] = [];
  private readonly k: number; private readonly ox: number; private readonly oy: number;
  constructor(private readonly W: number, private readonly H: number, private readonly D: Drawings) { super(1, 1); this.k = 800 / Math.min(W, H); this.ox = 400 - this.k * W / 2; this.oy = 400 - this.k * H / 2; }
  private X(x: number) { return this.k * x + this.ox; } private Y(y: number) { return this.k * y + this.oy; }
  // A dot is told as a sprite that is all ink: twice its radius wide (svg.ts divides by 80, and is given 40).
  override stamp(s: Sheet, layer: number, x: number, y: number, ax: number, ay: number, bx: number, by: number, _c: Rgb, alpha: number) { const wide = s === this.D.dots ? this.k * (this.D.dots.fill[layer] ?? 1) : this.k; (s === this.D.dots ? this.dots : s === this.D.stars || s === this.D.first!.sparks ? this.stars : s === this.D.first!.knots ? this.knots : s === this.D.first!.cores ? this.cores : this.beads).push({ x: this.X(x), y: this.Y(y), layer: 0, alpha, m: [ax * wide, ay * wide, bx * wide, by * wide] }); }
  override blot(b: Blot, x: number, y: number, radius: number, turn: number, _c: Rgb, alpha: number) { const d = 2 * this.k * radius * b.mean; this.dots.push({ x: this.X(x), y: this.Y(y), layer: 0, alpha, m: [d * Math.cos(turn), d * Math.sin(turn), -d * Math.sin(turn), d * Math.cos(turn)] }); }
  override stroke(s: Stroke, _c: Rgb, alpha = 1) { const o = this.pens[this.what]; for (let i = 0; i + 1 < s.n; i++) o.push(this.X(s.x[i]!), this.Y(s.y[i]!), this.X(s.x[i + 1]!), this.Y(s.y[i + 1]!), this.k * (s.w[i]! + s.w[i + 1]!) / 4, alpha, 0, 0); o.push(NaN, NaN, NaN, NaN, 0, 0, 0, 0); }
  override ribbon(_s: Sheet, row: number, r: Stroke, _u0: number, _u1: number, _c: Rgb, alpha: number) { const end = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(r.n - 1, i + 1), dx = r.x[b]! - r.x[a]!, dy = r.y[b]! - r.y[a]!, l = Math.hypot(dx, dy) || 1, w = r.w[i]! / 2; return [this.X(r.x[i]! - dy / l * w), this.Y(r.y[i]! + dx / l * w), this.X(r.x[i]! + dy / l * w), this.Y(r.y[i]! - dx / l * w)]; }; for (let i = 0; i + 1 < r.n; i++) { this.segs.push(...end(i), ...end(i + 1), 0, 0, 0, alpha); this.rows.push(row); } }
  override quad(_s: Sheet, row: number, p: readonly (readonly [number, number])[], u0: number, u1: number, _c: Rgb, alpha: number) { this.segs.push(...p.flatMap(q => [this.X(q[0]), this.Y(q[1])]), u0, u1, 0, alpha); this.rows.push(row); }
  override get size() { return { w: this.W, h: this.H }; }
}

/** The drawing as an SVG of 200 mm, one group a pen. */
export function drawnSvg(job: SvgJob, scene: DrawnScene, strokes: { w: number; h: number }): SvgResult {
  const empty = (cellW: number, cellH: number): Sheet => ({ cellW, cellH, count: 0, levels: [] }), hand = new Hand(job.hand), D: Drawings = { dots: { ...empty(1, 1), fill: job.fill }, stars: empty(1, 1), hand, first: { strokes: { ...empty(strokes.w, strokes.h), meta: job.sheets.strokes }, pieces: empty(32, 32), knots: empty(48, 48), cores: empty(128, 128), sparks: empty(64, 64), penlines: job.sheets.penlines } }; setHand(hand);
  const { w, h, camera, settings: s } = job, page = new Recorder(w, h, D), mode = MODES[s.mode];
  const home = Math.max(.5, Math.hypot(...cameraEye(camera))), turned = s.page && pageCamera(drawnUniform(camera, s, w, h, 0, 0, 512), w, h, home), sky = turned ? new PagePicture(s.page!, job.sheets, job.fill, turned.cam).view(turned.cam, turned.spare, home, s.page!.P.mTime) : s.field ? new FirstSky(job.params, s.field, job.sheets, job.fill).view(eyeOf(drawnUniform(camera, s, w, h, 0, 0, 512), w, h, home)) : undefined;
  drawPoints(page, (x, y, z) => projectPoint3DToScreen(camera, x, y, z), home, scene, job.light, D, { mode, pen: (s.pen ?? DRAWN.pen) * penOf(h), colour: false, own: s.own ?? (s.dots === 'first' ? 1 : DRAWN.own), wobble: s.wobble ?? DRAWN.wobble, lines: s.lines, dots: s.dots, sketch: s.sketch, crossing: s.crossing, sky, alone: !!turned, keyed: { w, h, rgb: new Float32Array(0) } });
  const segs = Float32Array.from(page.segs), segsU = new Uint32Array(segs.buffer); page.rows.forEach((r, i) => { segsU[RIBBON_SEG_WORDS * i + 10] = r; });
  const pens = (what: InkPage['what']): ExportLayer => { const caps = Float32Array.from(page.pens[what]); return { kind: 'capsules', gain: 1, caps, count: caps.length / CAPSULE_WORDS, hatch: 0, svgLayer: what }; };
  return buildSvg([{ kind: 'ribbons', atlas: 'strokes', gain: 1, segs, segsU, count: page.rows.length }, pens('arms'), pens('dust'), pens('cores'), pens('drawings'), { kind: 'sprites', atlas: 'cores', gain: 1, instances: page.cores }, { kind: 'sprites', atlas: 'knots', gain: 1, instances: page.knots }, { kind: 'sprites', atlas: 'pieces', gain: 1, instances: page.beads }, { kind: 'sprites', atlas: 'dots', gain: 1, instances: page.dots }, { kind: 'sprites', atlas: 'stars', gain: 1, instances: page.stars }],
    { seed: job.params.seed, dotSize: [40], strokes: { thick: job.sheets.strokes.thick, h: job.sheets.strokes.h } });
}

/** Makes the SVG off the page's thread. `job`: from DrawnStage.svgJob. */
export function svgFile(job: SvgJob): Promise<Blob> {
  return new Promise<Blob>((ok, fail) => { const w = spawn('drawing as SVG', () => new Worker(new URL('./export-worker.ts', import.meta.url), { type: 'module' }), why => { w.terminate(); fail(new Error(why)); }); w.onmessage = ({ data }: MessageEvent<string>) => { w.terminate(); ok(new Blob([data], { type: 'image/svg+xml' })); }; w.postMessage(job, { transfer: [job.light.buffer as ArrayBuffer] }); });
}

export interface GifAsk { settings: DrawnSettings; width: number; height: number; frames: number; /** Seconds the whole loop lasts. */ seconds: number; /** Draws the page at a share of the loop, 0 to 1, and leaves it at rest. */ at: (share: number) => Promise<void>; /** The stage's ink: DrawnStage.inkPixels. */ ink: () => Promise<Uint8ClampedArray>; progress?: (done: number, all: number) => void; encode?: GifEncoder }
/** A moving drawing. Its frames are the ink alone on the plate's flat colour, as the first engine's: grain would not fit 256 colours. */
export async function gifFile(ask: GifAsk): Promise<Blob> {
  const m = MODES[ask.settings.mode], to8 = (c: readonly number[]) => c.map(v => Math.round(255 * v)) as unknown as Rgb8, bytes = await recordGif({ width: ask.width, height: ask.height, frame: async t => { await ask.at(t); return ask.ink(); } }, { frames: ask.frames, end: 1, speed: 6 / ask.seconds, paper: to8(m.field), ink: to8(m.ink), mode: ask.settings.colour ?? m.colour ? 'cube' : 'ramp' }, ask.encode ?? encodeInWorker, ask.progress);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
}
