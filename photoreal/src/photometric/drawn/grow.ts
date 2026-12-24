/**
 * Grown marks: new dots and strokes as the owner's hand would have made them. Each begins from one real mark of the sheets (a row of hand.json, learned by
 * tools/drawn/intake/learn.py), moved part of the way toward one that is like it, so that weight, length, bend, shake and ends go together as they do in the hand.
 * They are GROWN, not drawn by the owner, and carry that name wherever they are kept.
 */
import { unit } from './chance';
import type { Stroke } from './hand';

export interface StrokeRow { id: string; family: string; w: number; long: number; bend: number; width: number[]; deep: number[]; shake: number; spec: number[] }
export interface DotRow { id: string; size: number; aspect: number; waves: [number, number][]; mean: number; deep: number }
export interface HandData { strokes: StrokeRow[]; dots: DotRow[] }
/** Edge of a grown dot: distance from its middle over its mean radius, by angle, as eight-fold waves. */
export interface Blot { mean: number; waves: number[]; deep: number; size: number }
/** Shake is known in five bands, in turns for one line width of way. */
const BANDS = [[.02, .05], [.05, .1], [.1, .2], [.2, .4], [.4, .8]] as const;

export class Hand {
  private readonly byFamily = new Map<string, StrokeRow[]>();
  private readonly dots: DotRow[];
  constructor(data: HandData) {
    for (const s of data.strokes) { if (s.shake > .5 || s.width.some(w => w > 2.6)) continue; (this.byFamily.get(s.family) ?? this.byFamily.set(s.family, []).get(s.family)!).push(s); (this.byFamily.get('any') ?? this.byFamily.set('any', []).get('any')!).push(s); }
    this.dots = [...data.dots].sort((a, b) => a.size - b.size);
  }

  /** A real stroke of about this length and bend, and one like it. */
  private like(long: number, bend: number, seed: number, family: string): [StrokeRow, StrokeRow, number] {
    const own = this.byFamily.get(family), all = own && own.length > 24 ? own : this.byFamily.get('any')!, l = Math.log(long), near = all.map(r => ({ r, d: Math.abs(Math.log(r.long) - l) + .35 * Math.abs(Math.abs(r.bend) - Math.abs(bend)) })).sort((a, b) => a.d - b.d).slice(0, 14);
    return [near[Math.floor(unit(seed, 61) * near.length)]!.r, near[Math.floor(unit(seed, 62) * near.length)]!.r, .45 * unit(seed, 63)];
  }

  /** The hand's weight and shake laid on a clean path. `width` in pixels. */
  stroke(path: ArrayLike<number>, width: number, seed: number, family = 'any', wobble = 1): Stroke & { deep: number } {
    const n = path.length / 2, x = new Float32Array(n), y = new Float32Array(n), w = new Float32Array(n), s = new Float32Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1]! + Math.hypot(path[2 * i]! - path[2 * i - 2]!, path[2 * i + 1]! - path[2 * i - 1]!);
    const len = Math.max(s[n - 1]!, 1e-3) / width, a0 = Math.atan2(path[3]! - path[1]!, path[2]! - path[0]!), a1 = Math.atan2(path[2 * n - 1]! - path[2 * n - 3]!, path[2 * n - 2]! - path[2 * n - 4]!), [p, q, t] = this.like(len, Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), seed, family), m = p.width.length;
    // A real stroke's first and last quarter keep their own length in widths; only the middle is stretched or left out.
    const row = p.long * (1 - t) + q.long * t, at = (v: number) => { const end = Math.min(.25 * row, .45 * len), f = v < end ? v / row : v > len - end ? 1 - (len - v) / row : end / row + (v - end) / Math.max(len - 2 * end, 1e-6) * (1 - 2 * end / row); return Math.min(Math.max(f, 0), 1) * (m - 1); };
    const read = (r: number[], f: number) => { const i = Math.min(Math.floor(f), m - 2), g = f - i; return r[i]! * (1 - g) + r[i + 1]! * g; };
    const waves: [number, number, number][] = []; BANDS.forEach(([lo, hi], b) => { const amp = p.spec[b]! * (1 - t) + q.spec[b]! * t; for (let k = 0; k < 3; k++) waves.push([amp * Math.SQRT2 / Math.sqrt(3), lo + (hi - lo) * unit(seed, 70 + 3 * b + k), 6.2832 * unit(seed, 90 + 3 * b + k)]); });
    for (let i = 0; i < n; i++) {
      const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1), tx = path[2 * b]! - path[2 * a]!, ty = path[2 * b + 1]! - path[2 * a + 1]!, l = Math.hypot(tx, ty) || 1, v = s[i]! / width, f = at(v); let off = 0; for (const [amp, fr, ph] of waves) off += amp * Math.sin(6.2832 * fr * v + ph);
      off *= wobble * width; x[i] = path[2 * i]! - ty / l * off; y[i] = path[2 * i + 1]! + tx / l * off; w[i] = Math.max(.35, read(p.width, f) * (1 - t) + read(q.width, f) * t) * width;
    }
    return { x, y, w, n, deep: p.deep[m >> 1]! };
  }

  /** A dot like the owner's of about this size (points of the sheet), never one of them. */
  dot(size: number, seed: number): Blot {
    const d = this.dots; let lo = 0, hi = d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (d[m]!.size < size) lo = m + 1; else hi = m; }
    const pick = (lane: number) => d[Math.min(d.length - 1, Math.max(0, lo + Math.round((unit(seed, lane) - .5) * Math.min(80, d.length / 3))))]!, a = pick(51), b = pick(52), t = .5 * unit(seed, 53);
    return { mean: a.mean * (1 - t) + b.mean * t, waves: a.waves.flatMap(([c, e], i) => [c * (1 - t) + b.waves[i]![0] * t, e * (1 - t) + b.waves[i]![1] * t]), deep: a.deep, size: a.size * (1 - t) + b.size * t };
  }
}
export const edgeOf = (b: Blot, angle: number) => { let r = b.mean; for (let k = 0; k < b.waves.length / 2; k++) r += b.waves[2 * k]! * Math.cos((k + 1) * angle) - b.waves[2 * k + 1]! * Math.sin((k + 1) * angle); return Math.max(.2, r); };
