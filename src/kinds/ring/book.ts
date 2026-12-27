/** All that is worked out for the rings of one planet under its suns, kept between pictures: long work away from the page or in slices, single tables on demand. */
import { heard } from '../../core/spawn';
import type { Ring } from '../../universe/systems/record';
import type { Sphere } from '../../engine/worlds/scene';
import type { Bands } from '../../core/light/bands';
import { ringsLaid, type RingWork } from '../planet/giants/jobs/work';
import type { V3 } from '../../core/light/sunlight';
import { inSlices } from '../../makers/galaxy/slices';
import { pastIce, sumsOf } from './bands';
import { dustLaw, planetShine, stoneScale, stones, type Sends, type Shows } from './shade';
import type { Rings } from './systems';
import { common, look, LOOK, ready, rung, RUNGS, rungOf, type Ready, type Sums } from './table';

/** Suns whose light on a ring is worked out; suns that cast its shadow. */
export const LIT = 2, CAST = 4;
export interface Under { /** sine of each sun's height over the ring's plane */ sines: number[]; bands: Bands; kelvin: number; inv: number; sends: Sends }
/** Finer rows of a part of the first sheet: inner end and width in the planet's radii, what every height of the eye shares, and for each sun its rungs. */
export interface Fine { r0: number; wide: number; common: Float32Array<ArrayBuffer>; looks: Float32Array<ArrayBuffer>[][]; lit: readonly { face: 0 | 1; rung: number; each: number; held: number }[] }
const cosine = (sine: number) => Math.max(Math.abs(sine), 1e-4);
const shown = new WeakMap<Sphere, RingBook>();
export const bookOf = (sphere: Sphere) => shown.get(sphere);
export const showBook = (sphere: Sphere, book: RingBook | null) => {
  if (book) shown.set(sphere, book); else shown.delete(sphere);
};

export class RingBook {
  readonly rings: Rings; readonly scale: number; readonly edges: { from: number; to: number }; readonly sheets: Ready[]; readonly commons: Float32Array<ArrayBuffer>[];
  /** Colour of the dust of each sheet, and share of light its grains keep: they glow with that. */
  readonly dust: V3[] = []; readonly glow: V3[] = [];
  shine: Float32Array<ArrayBuffer> = new Float32Array(0);
  private readonly looks = new Map<string, Float32Array<ArrayBuffer>>(); private readonly coming = new Set<string>();
  private constructor(readonly under: Under, readonly sums: Sums, private readonly work: RingWork) {
    const { rings, sheets, commons } = work; this.rings = rings; this.sheets = sheets; this.commons = commons; this.scale = stoneScale(rings.power);
    const s = rings.sheets[0]!; let a = 0, b = s.tau.length - 1; while (a < b && !(s.tau[a]! > 1e-3)) a++; while (b > a && !(s.tau[b]! > 1e-3)) b--;
    this.edges = a < b ? { from: s.r0 + a * s.dr, to: s.r0 + b * s.dr } : { from: s.r0, to: s.r0 + s.tau.length * s.dr };
    for (const [i, q] of rings.sheets.entries()) {
      this.dust.push([0, 1, 2].map(c => sums.channels[c]!.reduce((x, m, l) => x + m * q.wDust[l]!, 0)) as V3);
      let all = 0; const kept = [0, 0, 0]; for (let k = 0; k < q.tau.length; k += 16) { const t = q.tau[k]!; all += t; for (let c = 0; c < 3; c++) kept[c]! += t * (1 - sheets[i]!.big[3 * k + c]!); }
      this.glow.push(kept.map(x => all ? x / all : 0) as V3);
    }
  }
  static async make(ring: Ring, radiusM: number, under: Under, across: readonly [number, number]): Promise<RingBook> {
    const sums = sumsOf(under.bands, under.kelvin, pastIce), o = new RingBook(under, sums, await ringsLaid({ ring, radiusM, sums, across, mu0s: under.sines.slice(0, CAST).map(cosine), lit: LIT }));
    o.shine = await inSlices(planetShine(under.sends, under.sines[0] ?? 0, under.inv, o.edges.from, o.edges.to));
    return o;
  }
  /** The table of one sheet for one sun, one rung of the eye's height and one side. */
  look(sheet: number, sun: number, face: 0 | 1, j: number): Float32Array<ArrayBuffer> {
    const key = `${sheet} ${sun} ${face} ${j}`; let t = this.looks.get(key);
    if (!t) this.looks.set(key, t = look(this.sheets[sheet]!, this.sums, this.work.slabs[sun]!, cosine(this.under.sines[sun]!), rung(j), face));
    return t;
  }
  /** Rows of `across` stretches for `long` radii of the first sheet from the `first` on, at the rungs and faces of the suns in `lit`. */
  *finer(first: number, long: number, across: number, lit: Fine['lit']): Generator<void, Fine> {
    const S = this.sheets[0]!.sheet, L = S.w.length / S.tau.length, cut = (a: Float64Array, k = 1) => a.subarray(first * k, (first + long) * k), mu0s = this.under.sines.slice(0, CAST).map(cosine);
    const part = ready({ ...S, r0: S.r0 + first * S.dr, tau: cut(S.tau), w: cut(S.w, L), dust: cut(S.dust), wake: S.wake && cut(S.wake) }, this.sums, across); yield;
    const o: Fine = { r0: S.r0 + (first - .5) * S.dr, wide: long * S.dr, common: common(part, mu0s), looks: lit.map(() => []), lit }; yield;
    for (const [sun, l] of lit.entries()) for (let j = 0; j < l.held; j++) { o.looks[sun]!.push(look(part, this.sums, this.work.slabs[sun]!, mu0s[sun]!, rung(Math.min(l.rung + j * l.each, RUNGS - 1)), l.face)); yield; }
    return o;
  }
  /** Ahead of the eye: the rungs beside those in use, one at a time between frames. */
  ahead(sheet: number, sun: number, face: 0 | 1, from: number, to: number): void {
    for (const j of [from - 1, to + 1]) {
      const key = `${sheet} ${sun} ${face} ${j}`;
      if (j < 0 || j >= RUNGS || this.looks.has(key) || this.coming.has(key)) continue;
      this.coming.add(key); const me = this;
      heard(inSlices((function* () { yield; me.look(sheet, sun, face, j); })()).finally(() => this.coming.delete(key)), 'A picture of a ring could not be made ahead of time');
    }
  }
  /** The ring as the planet sees it, for its light on the planet's night: scene.py `ring_light` without wakes and strands. */
  *shows(): Generator<void, Shows> {
    const s = this.sheets[0]!, D = this.dust[0]!, wide = s.sheet.tau.length * s.sheet.dr, fast = [...Array(9).keys()].map(k => 4 * k), at = (face: 0 | 1, k: number) => this.look(0, 0, face, fast[k]!);
    for (const face of [0, 1] as const) for (let k = 0; k < 9; k++) { at(face, k); yield; }
    const level = Math.max(0, Math.log2(s.across) - 5), from = 2 * s.across - (2 * s.across >> level), n = s.across >> level;
    return (r, mu, face, c) => {
      const x = rungOf(mu) / 4, k = Math.min(Math.floor(x), 7), a = rung(fast[k]!), f = Math.min(Math.max((mu - a) / (rung(fast[k + 1]!) - a), 0), 1), i = Math.min(Math.max(Math.floor((r - s.sheet.r0) / wide * n), 0), n - 1), one = at(face, k), two = at(face, k + 1), v = (m: number) => one[(from + i) * LOOK + m]! * (1 - f) + two[(from + i) * LOOK + m]! * f;
      const B = stones(c, this.rings, this.scale), d = dustLaw(c) * v(4);
      return [v(1) * B + d * D[0] + v(5), v(2) * B + d * D[1] + v(6), v(3) * B + d * D[2] + v(7)];
    };
  }
}
