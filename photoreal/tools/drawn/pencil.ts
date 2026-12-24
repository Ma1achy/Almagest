/**
 * Graphite on paper, for pencil illustrations. What lies on the page is an amount of lead: strokes add to each other, a light touch catches only the peaks of the paper,
 * and a rubbed tone fills the hollows. Light is bare paper here, so shade is drawn, not light.
 */
import { noise1, unit } from '../../src/photometric/drawn/chance'; import { byHand } from '../../src/photometric/drawn/hand'; import { Cells, grown } from '../../src/photometric/drawn/tone'; import { smooth } from './solid';

/** Pressure along a stroke, 0 to 1: it comes down, leans in, and lifts off. `peak`: where it is heaviest. */
export const swell = (t: number, peak: number, start = .22, end = .34) => smooth(0, start, t) * smooth(0, end, 1 - t) * (.55 + .45 * Math.exp(-(((t - peak) / .38) ** 2)));

export interface Line { /** Points on the page: x, y, x, y. */ path: number[]; width: number; press: number; id: number; wobble?: number; /** Lead wanted at a place, 0 to 1: the stroke fades where it is not. */ at?: (x: number, y: number) => number; start?: number; end?: number }
export interface Seed { x: number; y: number; id: number; rank: number }

export class Lead {
  readonly lead: Float32Array; readonly rubbed: Float32Array; private readonly touch: Float32Array; strokes = 0;
  constructor(readonly w: number, readonly h: number) { this.lead = new Float32Array(w * h); this.rubbed = new Float32Array(w * h); this.touch = new Float32Array(w * h); }
  line(l: Line) {
    if (l.path.length < 6) return; const s = byHand(l.path, Math.max(1.2, l.width), l.id, l.wobble ?? 1), { w, h, touch } = this, hit: number[] = [], peak = .25 + .5 * unit(l.id, 61); this.strokes++;
    const run = new Float32Array(s.n); for (let i = 1; i < s.n; i++) run[i] = run[i - 1]! + Math.hypot(s.x[i]! - s.x[i - 1]!, s.y[i]! - s.y[i - 1]!); const all = run[s.n - 1]! || 1;
    const press = (i: number) => l.press * swell(run[i]! / all, peak, l.start, l.end) * (1 + .22 * noise1(l.id + 5, run[i]! / 17)) * (l.at ? l.at(s.x[i]!, s.y[i]!) : 1);
    for (let i = 1; i < s.n; i++) { const ax = s.x[i - 1]!, ay = s.y[i - 1]!, bx = s.x[i]!, by = s.y[i]!, pa = press(i - 1), pb = press(i); if (pa + pb < .02) continue; const k = l.width / Math.max(1.2, l.width), ra = .5 * s.w[i - 1]! * k * (.5 + .7 * Math.min(1, pa / l.press)), rb = .5 * s.w[i]! * k * (.5 + .7 * Math.min(1, pb / l.press)), r = Math.max(ra, rb) + 1, dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy || 1e-9;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(h - 1, Math.max(ay, by) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(w - 1, Math.max(ax, bx) + r); x++) {
        const t = Math.min(1, Math.max(0, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / d2)), d = Math.hypot(x + .5 - ax - t * dx, y + .5 - ay - t * dy), R = ra + (rb - ra) * t, a = Math.min(1, Math.max(0, R + .5 - d)) * Math.min(1, 2 * R) * (pa + (pb - pa) * t); if (a <= .004) continue; const o = y * w + x; if (!touch[o]) hit.push(o); if (a > touch[o]!) touch[o] = a; } }
    for (const o of hit) { this.lead[o]! += touch[o]!; touch[o] = 0; }
  }
  /**
   * Hatching: as many strokes as the tone asks for. `tone` 0 to 1 a pixel; between `lo` and `hi` this layer comes in. `path` gives a stroke through a seed, on its thing, or null
   * where the thing is hidden. Seeds keep their rank, so darker tone only adds strokes.
   */
  hatch(tone: Float32Array, seeds: readonly Seed[], ask: { lo: number; hi: number; apart: number; long: number; width: number; press: number; path: (s: Seed) => number[] | null; wobble?: number; within?: (x: number, y: number) => boolean }) {
    const { w, h } = this, px = 14, cells = new Cells(w, h, px), f = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); return i < 0 || j < 0 || i >= w || j >= h || ask.within && !ask.within(i, j) ? 0 : smooth(ask.lo, ask.hi, tone[j * w + i]!); };
    for (let j = 0; j < cells.ny; j++) for (let i = 0; i < cells.nx; i++) cells.want[j * cells.nx + i] = f(Math.min(w - 1, i * px), Math.min(h - 1, j * px)) * px * px / ask.apart; for (const s of seeds) cells.offer(s.x, s.y, ask.long); cells.finish();
    for (const s of seeds) { if (s.x < 0 || s.y < 0 || s.x >= w || s.y >= h) continue; const g = grown(s.rank, cells.at(s.x, s.y)); if (g < .05) continue; const path = ask.path(s); if (path) this.line({ path, width: ask.width * (.75 + .5 * unit(s.id, 62)), press: ask.press * g * (.7 + .6 * unit(s.id, 63)), id: s.id, wobble: ask.wobble, at: (x, y) => .25 * Number(f(x, y) > 0) + .75 * f(x, y) }); }
  }
  /** Rubs tone in with a finger or a stump: uneven, and a little past the line. */
  rub(tone: Float32Array, amount: number) { for (let i = 0; i < tone.length; i++) { const x = i % this.w, y = Math.floor(i / this.w); this.rubbed[i]! += tone[i]! * amount * (1 + .35 * noise1(901, (x + .6 * y) / 23) + .2 * noise1(902, (x - .8 * y) / 9)); } }
  /** Darkness on the page, 0 to 1. */
  dark(tooth: Float32Array, size: number): Float32Array { return this.lead.map((a, i) => { const x = i % this.w, y = Math.floor(i / this.w), t = tooth[(y % size) * size + x % size]!, caught = a * smooth(0, .75, t - .62 + 1.15 * Math.min(1, a) + .25), under = this.rubbed[i]! * (.72 + .5 * t); return .87 * (1 - Math.exp(-1.35 * caught - under)); }); }
}
/** Lead over a coloured or bare sheet. */
export const onPaper = (sheet: Float32Array, dark: Float32Array): Uint8Array => Uint8Array.from(sheet, (v, k) => { const d = dark[Math.floor(k / 3)]!, lead = [.2, .2, .225][k % 3]!; return Math.round(255 * Math.min(1, Math.max(0, v * (1 - d) + lead * v * d))); });
