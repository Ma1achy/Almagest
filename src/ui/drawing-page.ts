/** A drawn look: how it is laid, and as a file, an SVG for pen plotters and a GIF of the galaxy turning once. Shown only while a drawn look is chosen. It comes with the engine. */
import { gifFile, svgFile } from '../engine/drawn/export';
import { timeOf } from '../session/scene-time';
import { MERGER_MAX_MTIME } from '../makers/galaxy/sim/merger-sim';
import { gifFileName } from '../engine/drawn/first/record';
import type { Digicam } from './digicam';
import { readLink } from './history';
import type { Picture, Row } from './rows';

/** The GIF's longer side, pixels, its pictures, and s for one turn. */
export const GIF = { side: 640, frames: 48, seconds: 6 } as const;
/** A page of ink made smaller, by the mean of the pixels under each. */
export function smaller(from: Uint8ClampedArray, w: number, h: number, W: number, H: number): Uint8ClampedArray {
  if (W === w && H === h) return from;
  const out = new Uint8ClampedArray(4 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H)), sum = [0, 0, 0, 0];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let c = 0; c < 4; c++) sum[c]! += from[4 * (j * w + i) + c]!;
    for (let c = 0; c < 4; c++) out[4 * (y * W + x) + c] = sum[c]! / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
/** Looks that are drawn with a pen: only these have lines to write down. */
export const PENNED: readonly string[] = ['ink', 'chalk', 'observer', 'white-ink'];
/** The values of a drawing, in the order they are shown. */
export const DRAWING = ['drawn', 'drawnLines', 'drawnDots', 'drawnSketch', 'drawnPen', 'drawnSlip'];
export class DrawingPage {
  private busy: 'svg' | 'gif' | null = null; private stop = false;
  constructor(private readonly m: Digicam) {}
  /** The line of the camera's column, while a drawn look is chosen. */
  line(): Row[] {
    const m = this.m, r = m.from(['drawn'])[0]; if (!r || !m.engine!.session.obs.drawn) return [];
    return [{ id: 'drawn', name: r.name, text: r.text, does: 'Change', run: () => m.open('parts', { slot: 'drawn', beside: true, row: 0 }) }];
  }
  /** Left and right turn a value; the middle is done with them. */
  rows(): Row[] { return this.m.from(DRAWING).map(r => ({ ...r, run: () => { this.m.sound('ok'); this.m.closePage(); } })); }
  /** Lines of the share page, for a picture of a galaxy that was taken in a drawn look. Only one that is turned about can go round once. */
  shareRows(p: Picture): Row[] {
    const s = p.system ? null : readLink(p.hash), d = s?.obs.drawn; if (!s || !d || s.obs.presentMode !== 1) return [];
    const one = (id: 'svg' | 'gif', name: string, work: () => Promise<void>): Row => ({ id: 'save-' + id, name, text: id.toUpperCase(), held: !!this.busy && this.busy !== id, does: this.busy === id ? id === 'gif' ? 'Stop' : '' : 'Save', run: () => {
      if (this.busy) { if (this.busy === 'gif') this.stop = true; return; }
      this.busy = id; this.stop = false; this.m.heard(this.at(p, work).finally(() => { this.busy = null; this.m.touch(); }), 'Not saved'); this.m.touch();
    } });
    return [...PENNED.includes(d.mode) ? [one('svg', 'Save drawing', () => this.svg())] : [], ...s.params.mergerActive ? [one('gif', 'Save merger', () => this.gif(true))] : s.camera.mode === 'orbit' ? [one('gif', 'Save turning', () => this.gif())] : []];
  }
  /** Works at the picture's own view, and gives back the one that was there. */
  private async at(p: Picture, work: () => Promise<void>) {
    const e = this.m.engine!, here = e.saved(); if (here.hash === p.hash && !here.system) return work();
    if (!e.restore(p)) throw new Error('The view of this picture could not be opened');
    try { await work(); } finally { e.restore(here); }
  }
  private stage() { const s = this.m.engine!.session.renderer.drawing; if (!s) throw new Error('No drawing on the page yet'); return s; }
  private saved(file: Blob, name: string) { this.m.out.download(file, name); this.m.sound('saved'); this.m.tell('Saved', 'green'); }
  private async svg() {
    const e = this.m.engine!, s = e.session; this.m.tell('Saving', 'white', 60000); await e.take();
    this.saved(await svgFile(await this.stage().svgJob(s.params, s.camera, s.obs.drawn!)), `almagest-${s.params.seed}.svg`);
  }
  /** One turn, or a merger from its beginning to its end. */
  private async gif(merger = false) {
    const e = this.m.engine!, s = e.session, c = s.camera, from = c.azDeg, time = s.clock.now, playing = s.timelinePlaying, w = c.width, h = c.height, k = Math.min(1, GIF.side / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
    try {
      s.timelinePlaying = false;
      const file = await gifFile({ settings: s.obs.drawn!, width: W, height: H, frames: GIF.frames, seconds: GIF.seconds,
        at: async share => { if (this.stop) throw new Error('Stopped'); if (merger) e.setMoment(timeOf(s, 'mTime', MERGER_MAX_MTIME * share)); else { c.azDeg = from + 360 * share; s.markDirty(); } await e.take(); },
        ink: async () => { const p = await this.stage().inkPixels(); if (p.length !== 4 * w * h) throw new Error('The window changed while it was drawn'); return smaller(p, w, h, W, H); }, progress: (n, all) => { this.m.tell(`Drawing ${n} of ${all}`, 'white', 60000); } });
      this.saved(file, gifFileName(s.params.seed));
    } catch (e) { if (!this.stop) throw e; this.m.tell('Stopped'); } finally { s.timelinePlaying = playing; if (merger) e.setMoment(time); else { c.azDeg = from; s.markDirty(); } }
  }
}
