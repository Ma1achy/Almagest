/** The trees and bushes of a site, by living-ground/place.ts `wood`: candidates on a jittered lattice in three sizes, the fitter and larger keeps the ground, small ones live in what is left. */
import { hash4 } from '../../photometric/body/land/noise';
import type { Place } from '../grow';
import { TAU, type V3, clamp, mix, noise, sat, smooth } from '../kit';
import { TREES } from '../trees/all';
import type { TreeSpecies } from '../trees/types';
import { type Site, type Spot, bell, denseAt, u01 } from './site';

export interface Stem { x: number; y: number; z: number; S: TreeSpecies; age: number; crowd: number; side: V3; lean: number; yaw: number; id: number; R: number; bush: boolean; T: number; wet: number; snag?: boolean }
/** Who may stand there. `young`, `bushy`: over the usual share of young trees and of bushes. `browse`: height eaten clean by animals, m. `large`: leaves out the young. `about`: trees in this circle also learn which side their light comes from. */
export interface Woods { trees: readonly string[]; bushes?: readonly string[]; dense?: number; young?: number; bushy?: number; browse?: number; large?: boolean; about?: readonly [number, number, number] }

/** The colour and loss of its leaves: 0 summer to 1 brown; share already down. */
export interface Turn { autumn: number; bare: number }
/** What the years did to a tree here, from its climate and its own number. */
export function life(s: Pick<Stem, 'S' | 'id' | 'age' | 'T' | 'wet' | 'bush' | 'snag'>, browse = 0): Partial<Place> {
  const u = (k: number) => ((s.id >>> k) & 255) / 255, tree = !s.bush && s.S.form !== 'column' && s.S.form !== 'fork', humid = smooth(0.62, 0.9, s.wet), warm = smooth(13, 21, s.T);
  if (s.snag && s.S.form !== 'palm' && tree) return { snag: true };
  if (!tree) return {};
  const o: Partial<Place> = { storm: s.age > 0.5 ? u(5) ** 2 * 0.9 : 0, dieback: s.age > 0.9 && u(11) > 0.55 ? 0.7 * u(2) : 0.12 * u(2) };
  if (browse) o.browse = browse;
  if (s.S.form === 'crown' && s.T > 5 && s.wet > 0.42 && s.T < 21 && u(17) > 0.68) o.ivy = 0.25 + 0.75 * u(8);
  if (humid > 0.05 && s.S.form !== 'palm') { o.epi = humid * (warm > 0.5 ? 0.55 : 0.8) * (0.3 + 0.7 * u(14)); o.T = Math.round(s.T); }
  if (warm * humid > 0.3 && s.S.form === 'crown') o.liana = humid * u(20);
  return o;
}
/** Without what sits on its boughs, which nobody draws yet: trees that differ in that alone are one form. */
const seen = ({ ivy: _i, epi: _e, liana: _l, T: _t, ...rest }: Partial<Place>): Partial<Place> => rest;
/** The grown tree that stands for a stem, and how much larger or smaller it is put. Few forms are shared by all of a kind (`shared`); a stem close to where the place is looked at from grows for its own spot. */
export function grownFor(s: Stem, browse: number | undefined, own: boolean): { E: Place; variant: number; size: number; turn: number; far: number } {
  const far = sharedOf(s, browse);
  if (own) return { E: { age: s.age, seed: s.id % 100003, crowd: s.crowd, side: s.side, lean: s.lean, ...seen(life(s, browse)) }, variant: 0, size: 1, turn: 0, far: far.number };
  const { ag, cr, dead, v, mid } = far;
  const years = dead ? { snag: true } : ag > 1 && !s.bush ? life({ S: s.S, id: Math.imul(v * 7 + ag, 0x9E3779B1) >>> 0, age: mid, T: s.T, wet: Math.round(s.wet * 5) / 5, bush: false }, browse) : {};
  return { E: { age: mid, seed: v * 37 + ag + 5, crowd: cr * 0.8, ...seen(years) }, variant: v, size: clamp((s.age / mid) ** 0.4, 0.8, 1.25), turn: s.yaw, far: far.number };
}
const AGES = [0.12, 0.45, 0.8, 1.05] as const;
/** Which of the shared forms stands for a stem. `number`: its place among `sharedForms`; the dead come after the living. */
function sharedOf(s: Stem, browse?: number) { const ag = s.bush ? 1 : Math.min(3, Math.floor(s.age * 3.2)), cr = s.crowd > 0.45 ? 1 : 0, dead = !!life(s, browse).snag, v = s.id % (s.bush ? 2 : 3); return { ag, cr, dead, v, mid: s.bush ? 0.8 : AGES[ag]!, number: dead ? 24 + ag : s.bush ? v : ag * 6 + cr * 3 + v }; }
/** All shared forms of a kind, as they are seen from afar: what sits on their boughs is left out. */
export function sharedForms(S: TreeSpecies, bush: boolean, browse = 0): Place[] {
  if (bush) return [0, 1].map(v => ({ age: 0.8, seed: v * 37 + 1 + 5, crowd: 0 }));
  return [...AGES.flatMap((age, ag) => [0, 1].flatMap(cr => [0, 1, 2].map((v): Place => ({ age, seed: v * 37 + ag + 5, crowd: cr * 0.8, ...ag > 1 ? seen(life({ S, id: Math.imul(v * 7 + ag, 0x9E3779B1) >>> 0, age, T: 10, wet: 0.5, bush: false }, browse)) : {} })))), ...AGES.map((age): Place => ({ age, seed: 5, crowd: 0.8, snag: true }))];
}
const suits = (S: TreeSpecies, p: Spot): number => bell((p.T - S.niche.T) / S.niche.dT) * bell((p.wet - S.niche.wet) / S.niche.dw) * smooth(1.3, 0.5, Math.hypot(p.gx, p.gy)) * smooth(0, 0.25, p.soil);

/** Trees and bushes within a square. */
export function wood(site: Site, x0: number, y0: number, x1: number, y1: number, o: Woods): Stem[] {
  const seed = site.seed, out: Stem[] = [], K = o.trees.map(k => TREES[k]!), dens = (x: number, y: number, p: Spot) => denseAt(site, x, y, p, o.dense);
  const pick = (x: number, y: number, p: Spot, shade: number, r: number): { S: TreeSpecies; w: number } | null => {
    let t = 0;
    const w = K.map((S, q) => { const v = suits(S, p) * (0.12 + smooth(-0.35, 0.5, noise(x / 65 + q * 17, y / 65, q * 3.3, seed) + 0.5 * noise(x / 19, y / 19 + q * 11, q, seed))) * mix(1, sat(S.niche.shade * 1.6 - 0.15), shade); t += v; return v; });
    if (t < 0.02) return null;
    r *= t;
    for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r <= 0) return { S: K[i]!, w: w[i]! }; }
    return { S: K[K.length - 1]!, w: 0.1 };
  };
  const big = Math.max(...K.map(S => S.R)), sizes = [{ d: big * 1.12, age: [0.75, 1.15], p: 0.92 }, { d: big * 0.62, age: [0.28, 0.6], p: 0.55 }, { d: Math.max(1.6, big * 0.28), age: [0.05, 0.2], p: 0.4 }] as const;
  const cells = new Map<string, Stem[]>(), G = big * 1.2, near = (x: number, y: number, f: (s: Stem) => void) => { const a = Math.floor(x / G), b = Math.floor(y / G); for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) for (const s of cells.get(`${a + i},${b + j}`) ?? []) f(s); };
  sizes.forEach((c, q) => {
    if (q === 2 && o.large) return;
    const i0 = Math.floor((x0 - big) / c.d), i1 = Math.ceil((x1 + big) / c.d), j0 = Math.floor((y0 - big) / c.d), j1 = Math.ceil((y1 + big) / c.d), cand: { s: Stem; rank: number }[] = [];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const x = (i + u01(i, j, 1 + 9 * q, seed)) * c.d, y = (j + u01(i, j, 2 + 9 * q, seed)) * c.d, p = site.at(x, y), D = dens(x, y, p);
      if (u01(i, j, 3 + 9 * q, seed) > (q ? c.p * (o.young ?? 1) * (0.10 + 0.9 * sat(3.2 * D * (1.25 - D))) : c.p) * smooth(0.02, 0.5, D) ** (q ? 0.6 : 1.1)) continue;
      const s = pick(x, y, p, q ? D * 0.85 : 0, u01(i, j, 4 + 9 * q, seed));
      if (!s) continue;
      const e = 6, close = !!o.about && Math.hypot(x - o.about[0], y - o.about[1]) < o.about[2], gx = !close ? 0 : dens(x + e, y, site.at(x + e, y)) - dens(x - e, y, site.at(x - e, y)), gy = !close ? 0 : dens(x, y + e, site.at(x, y + e)) - dens(x, y - e, site.at(x, y - e)), g = Math.hypot(gx, gy);
      const age = mix(c.age[0], c.age[1], u01(i, j, 5 + 9 * q, seed)) * (1 + 0.28 * noise(x / 90, y / 90, 6.6, seed)) * mix(0.75, 1, smooth(0.1, 0.6, D));
      cand.push({ rank: age * (0.6 + 0.6 * u01(i, j, 6 + 9 * q, seed)) * (0.5 + s.w), s: { x, y, z: p.z, S: s.S, age, crowd: sat(smooth(0.35, 0.95, D) * (q === 2 ? 0.7 : 1)), side: g > 0.02 ? [-gx / g, -gy / g, 0] : [0, 0, 0], lean: sat(g * 1.6), T: p.T, wet: p.wet, snag: q < 2 && u01(i, j, 151 + q, seed) < (site.snags ?? 0.05), yaw: u01(i, j, 7 + 9 * q, seed) * TAU, id: hash4(i, j, 8 + 9 * q, seed), R: s.S.R * Math.min(1, age ** 0.7) * (1 - 0.45 * smooth(0.35, 0.95, D)), bush: false } });
    }
    cand.sort((a, b) => b.rank - a.rank);
    for (const { s } of cand) {
      let ok = true;
      near(s.x, s.y, t => { const d = Math.hypot(t.x - s.x, t.y - s.y); if (d < (q === 0 ? 0.80 * (s.R + t.R) : q === 1 ? 0.45 * (s.R + t.R) : 0.35 + 0.18 * t.R)) ok = false; });
      if (!ok) continue;
      const k = `${Math.floor(s.x / G)},${Math.floor(s.y / G)}`, l = cells.get(k);
      if (l) l.push(s); else cells.set(k, [s]);
      if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
    }
  });
  for (const [bi, b] of (o.bushes ?? []).entries()) {
    const S = TREES[b]!, d = S.R * 2.6;
    for (let j = Math.floor(y0 / d); j < y1 / d; j++) for (let i = Math.floor(x0 / d); i < x1 / d; i++) {
      const x = (i + u01(i, j, 61 + bi, seed)) * d, y = (j + u01(i, j, 71 + bi, seed)) * d, p = site.at(x, y), D = dens(x, y, p);
      let light = 1;
      near(x, y, t => { if (Math.hypot(t.x - x, t.y - y) < t.R * 0.9) light *= 0.6; });
      const edge = Math.exp(-(((D - 0.35) / 0.25) ** 2));
      if (site.water !== undefined && p.z < site.water + 0.2) continue;
      if (u01(i, j, 81 + bi, seed) > suits(S, p) * mix(light, 0.35 + 0.65 * light, S.niche.shade) * (0.18 + 0.75 * edge) * smooth(-0.1, 0.5, noise(x / 14, y / 14, bi * 7, seed)) * 1.6 * (o.bushy ?? 1)) continue;
      const age = 0.3 + 0.8 * u01(i, j, 91 + bi, seed);
      out.push({ x, y, z: p.z, S, age, crowd: 0, side: [0, 0, 0], lean: 0, T: p.T, wet: p.wet, yaw: u01(i, j, 95 + bi, seed) * TAU, id: hash4(i, j, 99 + bi, seed), R: S.R * age ** 0.7, bush: true });
    }
  }
  return out;
}

/** Ground asked for about each tile, m; how many tiles are kept. */
const ROUND = 48, KEPT = 120;
/** What stands on a square, and, where the maker has them, the logs it found and its own light under the trees. */
export interface Stand<L = never> { stems: Stem[]; fallen?: L[]; light?: (x: number, y: number) => number }
/** The same trees whoever asks: worked out in tiles, each with the ground about it, and kept. */
export class Stems<L extends { x: number; y: number } = never> {
  private readonly tiles = new Map<string, Stand<L>>();
  private readonly shade = new Map<string, Float32Array>();
  constructor(private readonly ask: (x0: number, y0: number, x1: number, y1: number) => Stand<L>, /** Width of a tile, m: wide ones ask for less ground twice. */ private readonly tileM = 96) {}
  private tile(i: number, j: number): Stand<L> {
    const k = `${i},${j}`, x = i * this.tileM, y = j * this.tileM, mine = (p: { x: number; y: number }) => Math.floor(p.x / this.tileM) === i && Math.floor(p.y / this.tileM) === j, had = this.tiles.get(k);
    if (had) return keep(this.tiles, k, had);
    const all = this.ask(x - ROUND, y - ROUND, x + this.tileM + ROUND, y + this.tileM + ROUND);
    return keep(this.tiles, k, { ...all, stems: all.stems.filter(mine), fallen: all.fallen?.filter(mine) });
  }
  private *over(x0: number, y0: number, x1: number, y1: number): Iterable<Stand<L>> { for (let j = Math.floor(y0 / this.tileM); j * this.tileM < y1; j++) for (let i = Math.floor(x0 / this.tileM); i * this.tileM < x1; i++) yield this.tile(i, j); }
  /** Those whose foot is in the box. */
  in(x0: number, y0: number, x1: number, y1: number): Stem[] {
    const out: Stem[] = [];
    for (const t of this.over(x0, y0, x1, y1)) for (const s of t.stems) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
    return out;
  }
  /** Logs whose middle is in the box. */
  fallen(x0: number, y0: number, x1: number, y1: number): L[] { const out: L[] = []; for (const t of this.over(x0, y0, x1, y1)) for (const s of t.fallen ?? []) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s); return out; }
  /** Share of the sky the trees leave open, one value a metre as the old maker has it (`shade`). */
  light(x: number, y: number): number {
    const i = Math.floor(x / this.tileM), j = Math.floor(y / this.tileM), k = `${i},${j}`, far = 14, X = i * this.tileM, Y = j * this.tileM;
    const own = this.tile(i, j).light;
    if (own) return own(x, y);
    let g = this.shade.get(k);
    if (!g) {
      g = new Float32Array(this.tileM * this.tileM).fill(1);
      for (const s of this.in(X - far, Y - far, X + this.tileM + far, Y + this.tileM + far)) {
        const R = s.R * 1.02, t = s.bush ? 0.5 : 0.30;
        for (let b = Math.max(0, Math.floor(s.y - R - Y)); b <= Math.min(this.tileM - 1, s.y + R - Y); b++) for (let a = Math.max(0, Math.floor(s.x - R - X)); a <= Math.min(this.tileM - 1, s.x + R - X); a++) { const d = Math.hypot(a + 0.5 + X - s.x, b + 0.5 + Y - s.y) / R; if (d < 1) g[b * this.tileM + a]! *= mix(1, t, smooth(1, 0.6, d) * sat(s.S.lai / 4)); }
      }
    }
    return keep(this.shade, k, g)[(Math.floor(y) - Y) * this.tileM + Math.floor(x) - X]!;
  }
}
/** The last used stay. */
function keep<T>(m: Map<string, T>, k: string, v: T): T { m.delete(k); m.set(k, v); if (m.size > KEPT) m.delete(m.keys().next().value!); return v; }
