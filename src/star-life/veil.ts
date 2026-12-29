/**
 * The Petrova line seen near by: veils. Each tuft of strands (arc.ts) is one cloth that hangs along the tuft's own path, as wide as the tuft, and carries its cells and its lumps; so near and far are one thing, and at both ends the cloths
 * close up into the thin line. Across, a cloth is folded as cloth is that cannot stretch: a curve of fixed length whose direction swings. Its light is the cells over an area, over the cosine at which one looks through it: folds shine by
 * themselves. All that swings goes with the clock: a phase for each wave, worked out anew for every picture. Ours; the look follows the owner's references. Lengths in radii of the star.
 */
import { Generator } from '../small/numpy';
import { phase, rate, type Moment, type Rate } from '../universe/clock';
import { POINTS, KEPT, WAY, type Strand, type V3 } from './arc';

/** How a cloth is made: width over its tuft's; strength of folds, sway, gusts, streaks; how unlike cloths are, and how the share of cells tells; thickness (least cosine); how fast its waves run, radii an hour: about the cells' own speed mid-way; how much brighter a blaze is, a rare thick place. */
export const VEIL = { wide: 3.4, fold: .8, sway: 1, gust: .33, streak: .28, own: .7, level: .7, thin: .07, speed: 5, blaze: 5 } as const;
/** Turn of the cloth, rad; bends across it; radii along the stream for a turn. */
const FOLDS = [[.95, 1.3, 17], [.75, 2.6, 9], [.5, 5.2, 5.2], [.28, 10, 2.9], [.14, 19, 1.7]] as const, SWAYS = [[.55, 26], [.30, 11], [.13, 5]] as const, STREAKS = 14, GUSTS = 9, BLAZES = 2, TURN = 6.283;
/** Rows of four numbers a cloth, in this order: share, width, first turn, 1 on the way out; phases of the lumps, where on the way its drives turn round; slow turn: strength, phase; then sways, folds, streaks (two rows each), gusts, blazes. As petrova-veil.wgsl reads them. */
export const CLOTH = { sways: 3, folds: 3 + 6, streaks: 3 + 6 + 10, gusts: 3 + 6 + 10 + 2 * STREAKS, blazes: 3 + 6 + 10 + 2 * STREAKS + GUSTS, rows: 3 + 6 + 10 + 2 * STREAKS + GUSTS + BLAZES } as const;
export interface Cloths { /** place of each path at POINTS places, and how wide its tuft spreads there */ paths: Float32Array<ArrayBuffer>; /** CLOTH.rows x 4 numbers a cloth */ rows: Float32Array<ArrayBuffer>; /** middle of the way out at the same places */ middle: Float32Array<ArrayBuffer> }

/** `sets`: strands of the way out and back, in full. */
export function makeCloths(sets: readonly (readonly Strand[])[]): Cloths {
  const paths: number[] = [], rows: number[] = []; let index = 0;
  sets.forEach((set, back) => {
    const many = Math.max(...set.map(s => s.own)) + 1, from = rows.length; let all = 0, given = 0;
    for (let k = 0; k < many; k++) {
      const own = set.filter(s => s.own === k); if (!own.length) continue;
      for (let i = 0; i < POINTS; i++) { const at = [0, 1, 2].map(c => own.reduce((a, s) => a + s.W[i * KEPT]![c]!, 0) / own.length) as V3; paths.push(...at, Math.sqrt(own.reduce((a, s) => a + s.W[i * KEPT]!.reduce((b, x, c) => b + (x - at[c]!) ** 2, 0), 0) / own.length)); }
      const g = new Generator([7, 10 * index++]), even = (a: number, b: number) => a + (b - a) * g.random(), share = own.reduce((a, s) => a + s.share, 0), wide = VEIL.wide * even(.6, 1.5);
      const sways = SWAYS.flatMap(([a, l]) => [0, 1].flatMap(axis => { const w = TURN / l * even(.8, 1.25); return [VEIL.sway * a, w, even(0, 6.28), axis]; })), first = even(0, 6.28), slow = .6 * g.gauss(), slowly = even(0, 6.28);
      const folds = FOLDS.flatMap(([a, m, l]) => [-1, 1].flatMap(sign => { const across = m * Math.PI * even(.7, 1.3) * sign, along = TURN / l * even(.7, 1.3) / 2; return [VEIL.fold * a * .75, across, along, even(0, 6.28)]; }));
      const streaks = Array.from({ length: STREAKS }, (_, i) => { const m = i + 1, a = g.gauss() / m ** .55, p = even(0, 6.28), l = even(6, 30); return [VEIL.streak * a, m * 2.6, p, 1 / l, even(0, 6.28), 0, 0, 0]; }).flat();
      const gusts = Array.from({ length: GUSTS }, () => { const l = even(4, 16), a = g.gauss(), tilt = even(-2.2, 2.2); return [VEIL.gust * a, TURN / l, tilt, even(0, 6.28)]; }).flat(), blazes = Array.from({ length: BLAZES }, () => { const l = even(28, 60), side = even(-.55, .55), bend = even(0, 6.28); return [side, TURN / l, bend, even(0, 6.28)]; }).flat(), much = share ** VEIL.level * Math.exp(VEIL.own * g.gauss());
      all += share; given += much; rows.push(much, wide, first, back ? 0 : 1, ...own[0]!.phase, .5 + .022 * g.gauss(), slow, slowly, 0, 0, ...sways, ...folds, ...streaks, ...gusts, ...blazes);
    }
    // Uneven shares, the same cells in all.
    for (let o = from; o < rows.length; o += 4 * CLOTH.rows) rows[o]! *= all / given;
  });
  const out = sets[0]!, middle = new Float32Array(3 * POINTS); for (let i = 0; i < POINTS; i++) for (let c = 0; c < 3; c++) { const v = out.map(s => s.W[i * KEPT]![c]!).sort((a, b) => a - b); middle[3 * i + c] = (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2; }
  return { paths: Float32Array.from(paths), rows: Float32Array.from(rows), middle };
}
/** The waves of all cloths at a moment: strength, two frequencies and the phase then. The far end of a long time is as fine as its beginning, for each wave has a period of its own. */
export class Waves {
  private readonly turning: { at: number; period: Rate; first: number }[] = []; private readonly now: Float32Array<ArrayBuffer>;
  constructor(rows: Float32Array) {
    this.now = Float32Array.from(rows);
    for (let c = 0; c < rows.length; c += 4 * CLOTH.rows) {
      const add = (row: number, along: number) => this.turning.push({ at: c + 4 * row + (along === 1 ? 2 : 3), period: rate(2 * Math.PI / rows[c + 4 * row + along]! / VEIL.speed * 3600), first: rows[c + 4 * row + (along === 1 ? 2 : 3)]! });
      for (let i = 0; i < 6; i++) add(CLOTH.sways + i, 1); for (let i = 0; i < 10; i++) add(CLOTH.folds + i, 2);
      for (let i = 0; i < GUSTS + BLAZES; i++) { const o = c + 4 * (CLOTH.gusts + i); this.turning.push({ at: o + 3, period: rate(2 * Math.PI / rows[o + 1]! / VEIL.speed * 3600), first: rows[o + 3]! }); }
    }
  }
  at(since: Moment): Float32Array<ArrayBuffer> { for (const w of this.turning) this.now[w.at] = (w.first - 2 * Math.PI * phase(since, w.period)) % (2 * Math.PI); return this.now; }
}
/** Rows and columns of a cloth's net. */
export const NET = { rows: 320, cols: 64 } as const;
/** Shares of the way at which the rows of the net stand: close together where the eye is near the stream. And how near it is, radii. */
export function rowsFor(middle: Float32Array, eye: readonly number[], n: number = NET.rows): { at: Float32Array<ArrayBuffer>; near: number; /** where on the way that is, and which way the stream goes there */ f: number; flow: V3 } {
  const steps = 8, sum: number[] = [0], way: number[] = []; let near = Infinity, best = 0;
  for (let i = 0; i < (POINTS - 1) * steps + 1; i++) {
    const p = Math.min(Math.floor(i / steps), POINTS - 2), t = i / steps - p, d = Math.hypot(...[0, 1, 2].map(c => middle[3 * p + c]! + (middle[3 * p + 3 + c]! - middle[3 * p + c]!) * t - eye[c]!)); 
    const f = WAY[p * KEPT]! + (WAY[(p + 1) * KEPT]! - WAY[p * KEPT]!) * t; way.push(f); if (d < near) { near = d; best = i; } if (i) sum.push(sum[i - 1]! + (f - way[i - 1]!) / (d + 1.2));
  }
  const at = new Float32Array(n), all = sum[sum.length - 1]!; for (let i = 0, j = 0; i < n; i++) { const x = all * i / (n - 1); while (j + 2 < sum.length && sum[j + 1]! < x) j++; at[i] = way[j]! + (way[j + 1]! - way[j]!) * Math.min(1, (x - sum[j]!) / Math.max(sum[j + 1]! - sum[j]!, 1e-12)); }
  const p = Math.min(Math.floor(best / steps), POINTS - 2), go = [0, 1, 2].map(c => middle[3 * p + 3 + c]! - middle[3 * p + c]!), l = Math.hypot(...go) || 1;
  return { at, near, f: way[best]!, flow: go.map(x => x / l) as V3 };
}
