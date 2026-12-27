/**
 * Hand-placed dense gas near some young clusters: pillars, trunks, globules,
 * tails and lanes. Only gas is made here. The ultraviolet light then eats into
 * it, throws its shadow and lights its skin (crafted-front.ts); nothing in this
 * file knows where a rim will be.
 *
 * A piece is a chain of tapered capsules. Its surface is folded by the same
 * divergence-free turbulence tile that stirs the ionised gas (stir.ts), at two
 * scales with a phase of its own, and its density varies by the tile's fourth
 * channel, so no two pieces share an outline. The gas comes out of what the
 * front has swept up on its way (`share` of it), so the natural front stays put.
 *
 * Units: pc from the star, H per cm^3. Tags: [R] read, [M] recalled, [A] assumed.
 */
import { random } from '../../gas/clouds';
import { PC_CM } from '../../gas/light/ionisation';
import type { FrontMap } from '../front';

export type V3 = [number, number, number];
export type PieceKind = 'pillar' | 'tower' | 'hook' | 'arch' | 'globule' | 'comet' | 'lane';
/** a, b: ends; ra, rb: radii; na, nb: densities there. */
export interface Segment { a: V3; b: V3; ra: number; rb: number; na: number; nb: number }
export interface Piece {
  kind: PieceKind; segments: Segment[];
  /** Ball that holds the piece with its folds. */
  centre: V3; reach: number;
  /** Its turbulence: longest period (pc), fold depth (pc) and its place in the tile. */
  period: number; fold: number; phase: V3;
  /** Density contrast over CRAFT_ROUGH: lanes are torn, trunks are solid. */
  rough: number;
}
export interface CraftedGas { pieces: Piece[]; /** Hydrogen in them, H per cm^3 x pc^3. */ hydrogen: number; /** Part of the region's swept-up gas they took. */ share: number }

/** Most capsules a region may hold; the shader's tables are this long. */
export const CRAFT_SEGMENTS = 96, CRAFT_PIECES = 24;
/** Regions with crafted pieces, of those young enough [A]. */
const CRAFT_SHARE = 0.6;
/** Pieces take at most this much of the swept gas [A]. */
const MOST = 0.35;
/** A piece keeps at least about this much of its density [A]: still several magnitudes deep. */
const THINNEST = 0.33;
/** Contrast of the density inside a piece, rms of its logarithm at the two scales [A]. */
export const CRAFT_ROUGH = [0.55, 0.5] as const;
/** The second scale is this much finer, and folds this much less. */
export const CRAFT_FINER = 5.3, CRAFT_FINE_FOLD = 0.3;
/** Density falls as e^(-1.5 x^3), x = distance / radius: flat inside, a definite edge. */
export const craftProfile = (x: number) => x > 2.2 ? 0 : Math.exp(-1.5 * x * x * x);

/** Tile read (stir.ts readTile): displacement xyz with unit rms in all, and a unit-variance density channel. */
export type TileRead = (u: readonly number[]) => ArrayLike<number>;

export interface CraftSample { n: number; /** Radius of the capsule that set it, pc. */ radius: number; /** Free distance to the nearest piece, pc. */ gap: number }
/**
 * Crafted gas at p averaged over about `width` pc. `only`: the pieces to look at.
 */
export function craftDensity(g: CraftedGas, tile: TileRead, p: readonly number[], width: number, out: CraftSample, only?: readonly number[]) {
  out.n = 0; out.radius = 1; out.gap = 1e9;
  const count = only ? only.length : g.pieces.length;
  for (let k = 0; k < count; k++) {
    const q = g.pieces[only ? only[k]! : k]!;
    const x = p[0]! - q.centre[0], y = p[1]! - q.centre[1], z = p[2]! - q.centre[2], away = Math.sqrt(x * x + y * y + z * z) - q.reach;
    if (away > 0) { out.gap = Math.min(out.gap, away + 0.2 * q.reach); continue; }
    const s = 1 / q.period, u = [p[0]! * s + q.phase[0], p[1]! * s + q.phase[1], p[2]! * s + q.phase[2]];
    const A = tile(u);
    // Folds finer than the pixel only blur the edge.
    const fine = 1 - smooth(0.15, 0.6, width * CRAFT_FINER * 3 * s);
    const f = q.fold, c0 = CRAFT_ROUGH[0] * q.rough;
    let dx = f * A[0]!, dy = f * A[1]!, dz = f * A[2]!, lg = c0 * A[3]! - 0.5 * c0 * c0;
    if (fine > 0) {
      const B = tile([u[0]! * CRAFT_FINER + 0.37, u[1]! * CRAFT_FINER + 0.11, u[2]! * CRAFT_FINER + 0.73]), h = f * CRAFT_FINE_FOLD * fine, r = CRAFT_ROUGH[1] * q.rough * fine;
      dx += h * B[0]!; dy += h * B[1]!; dz += h * B[2]!; lg += r * B[3]! - 0.5 * r * r;
    }
    const px = p[0]! + dx, py = p[1]! + dy, pz = p[2]! + dz;
    let n = 0, rad = 1;
    for (const c of q.segments) {
      const bx = c.b[0] - c.a[0], by = c.b[1] - c.a[1], bz = c.b[2] - c.a[2], ox = px - c.a[0], oy = py - c.a[1], oz = pz - c.a[2];
      const t = Math.min(1, Math.max(0, (ox * bx + oy * by + oz * bz) / Math.max(bx * bx + by * by + bz * bz, 1e-12)));
      const ex = ox - t * bx, ey = oy - t * by, ez = oz - t * bz, r = c.ra + (c.rb - c.ra) * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez);
      out.gap = Math.min(out.gap, Math.max(d - 1.6 * r, 0.12 * r));
      const m = (c.na + (c.nb - c.na) * t) * craftProfile(d / Math.sqrt(r * r + 0.1 * width * width)) * r * r / (r * r + 0.1 * width * width);
      if (m > n) { n = m; rad = r; }
    }
    n *= Math.exp(lg);
    if (n > out.n) { out.n = n; out.radius = rad; }
  }
  return out;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------ placing

/** Gas a front map holds in its walls, H per cm^3 x pc^3. */
export function sweptGas(m: FrontMap) {
  let sum = 0;
  for (let t = 0; t < m.n * m.n; t++) sum += 4 * Math.PI * m.solid[t]! * m.closed[t]! * m.swept[t]! / PC_CM * m.R[t]! ** 2;
  return sum;
}

export interface CraftSite {
  seed: number; key: number; ageMyr: number;
  /** Mean front radius, pc, and the front toward a unit direction. */
  meanR: number; front: (d: V3) => number;
  /** Hydrogen the front has swept up, H per cm^3 x pc^3 (sweptGas). */
  swept: number;
}

const add = (a: V3, b: V3, s: number): V3 => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Draw {
  private lane = 0;
  constructor(private seed: number, private key: number) {}
  u() { return random(this.seed, this.key, 5000 + this.lane++); }
  in(a: number, b: number) { return a + (b - a) * this.u(); }
  n() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, this.u()))) * Math.cos(2 * Math.PI * this.u()); }
  /** Log-normal of median m, cut at 2 sigma. */
  ln(m: number, s: number) { return m * Math.exp(s * Math.max(-2, Math.min(2, this.n()))); }
  dir(): V3 { const z = this.in(-1, 1), a = 2 * Math.PI * this.u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }
  /** Unit vector across d. */
  side(d: V3): V3 { return unit(cross(d, this.dir())); }
  count(mean: number) { let k = 0, p = this.u(); const e = Math.exp(-mean); let c = e, s = e; while (p > s && k < 40) { k++; c *= mean / k; s += c; } return k; }
}

export const hasCrafted = (seed: number, key: number, ageMyr: number) => ageMyr > 0.15 && ageMyr < 6 && random(seed, key, 4999) < CRAFT_SHARE;

/** Chain of capsules through the nodes. */
const chain = (at: V3[], r: number[], n: number[]): Segment[] =>
  at.slice(1).map((b, i) => ({ a: at[i]!, b, ra: r[i]!, rb: r[i + 1]!, na: n[i]!, nb: n[i + 1]! }));

/**
 * A trunk from the wall toward the star. s runs from its foot (0) to its head (1).
 * `sway`: how far it wanders sideways over its length; `turn`: how far the head turns aside.
 */
function trunk(q: Draw, d: V3, R: number, L: number, r0: number, n0: number, sway: number, turn: number, knots: number, forks: number): Segment[] {
  const e = q.side(d), f = cross(d, e), N = 6 + Math.round(3 * Math.min(1, sway * 3));
  const lean = 0.22 * q.n(), p1 = 2 * Math.PI * q.u(), p2 = 2 * Math.PI * q.u(), w1 = q.in(0.5, 1.1), w2 = q.in(1.2, 2.3);
  const neck = q.in(0.5, 0.85), waist = q.in(0.55, 0.95), head = q.in(0.85, 1.7);
  const at: V3[] = [], rad: number[] = [], den: number[] = [];
  const wander = (s: number) => [sway * (Math.sin(2 * Math.PI * w1 * s + p1) - Math.sin(p1)), 0.6 * sway * (Math.sin(2 * Math.PI * w2 * s + p2) - Math.sin(p2))];
  for (let i = 0; i <= N; i++) {
    const s = i / N, [a, b] = wander(s) as [number, number], hook = turn * smooth(0.72, 1, s) ** 1.5;
    let p = d.map(x => x * (R + 0.3 * L - 1.3 * L * s * (1 - 0.12 * Math.abs(hook)))) as V3;
    p = add(add(p, e, L * (lean * s + a + 0.3 * hook)), f, L * b);
    at.push(p);
    const foot = 0.9 * (1 - smooth(0, 0.4, s)), body = waist + (1 - waist) * smooth(0.55, 0, s) + (head - waist) * smooth(neck, 1, s);
    rad.push(r0 * (body + foot) * q.in(0.8, 1.22));
    den.push(n0 * (0.18 + 0.82 * smooth(0, 0.6, s) + 0.25 * s) * q.in(0.8, 1.25));
  }
  const out = chain(at, rad, den), tip = at[N]!;
  for (let k = 0; k < knots; k++) {
    const c = add(add(tip, q.dir(), r0 * q.in(0.5, 1.5)), d, -r0 * q.in(-0.3, 0.9)), r = r0 * q.in(0.3, 0.8);
    out.push({ a: c, b: add(add(c, d, r0 * q.in(0.4, 1.8)), q.dir(), 0.4 * r0), ra: r, rb: 0.6 * r, na: 1.7 * n0, nb: n0 });
  }
  for (let k = 0; k < forks; k++) {
    // A shorter branch leaves the trunk and turns toward the star again.
    const i = 1 + Math.floor(q.u() * (N - 2)), from = at[i]!, side = q.side(d), l = L * q.in(0.15, 0.45), r = rad[i]! * q.in(0.35, 0.65), out2 = q.in(0.35, 0.8);
    const mid = add(add(from, side, out2 * l * 0.6), d, -0.35 * l), end = add(add(from, side, out2 * l * q.in(0.7, 1.1)), d, -l);
    out.push(...chain([from, mid, end], [r, 0.8 * r, r * q.in(0.6, 1.2)], [den[i]!, 0.9 * n0, 1.3 * n0]));
  }
  // Little fingers on its flanks, each behind a knot of its own.
  for (let k = q.count(1.6); k > 0; k--) {
    const i = 1 + Math.floor(q.u() * (N - 1)), r = r0 * q.in(0.14, 0.32), c = add(at[i]!, q.side(d), rad[i]! * q.in(0.6, 1.1));
    out.push({ a: add(c, d, r0), b: add(add(c, d, -r0 * q.in(0.6, 2.4)), q.dir(), 0.3 * r0), ra: 1.6 * r, rb: r, na: 0.8 * n0, nb: 1.6 * n0 });
  }
  return out;
}

function globule(q: Draw, at: V3, r: number, n: number, tail: number): Segment[] {
  const d = unit(at), out: Segment[] = [];
  // Lumps, not balls.
  for (let k = 1 + Math.floor(2.6 * q.u()); k > 0; k--) {
    const c = add(at, q.dir(), r * q.in(0.1, 0.9)), l = r * q.in(0.3, 1.7), s = r * q.in(0.45, 1);
    out.push({ a: c, b: add(c, q.dir(), l), ra: s, rb: s * q.in(0.4, 0.95), na: n * q.in(0.7, 1.3), nb: n * q.in(0.4, 1) });
  }
  if (tail > 0) {
    const e = q.side(d), m = add(add(at, d, 0.45 * tail * r), e, r * q.in(-0.7, 0.7)), z = add(add(at, d, tail * r), e, r * q.in(-1.6, 1.6));
    out.push(...chain([at, m, z], [0.85 * r, 0.62 * r, 0.3 * r], [0.5 * n, 0.2 * n, 0.05 * n]));
  }
  return out;
}

function lane(q: Draw, R: number, front: (d: V3) => number): Segment[][] {
  // A dust sheet seen as a lane: strands that run together, part and end. It lies in the skin of the cloud, about where
  // the light stops: dark from outside, lit only where the front has reached it.
  const d = q.dir(), e = q.side(d), f = cross(d, e), half = q.in(0.35, 0.95), N = 7, out: Segment[][] = [];
  const w = Math.min(R, 16) * q.ln(0.02, 0.4), n0 = q.ln(4200, 0.45), spine: V3[] = [];
  const r = q.in(1, 1.25) * Math.max(...[-0.6, 0, 0.6].map(a => front(unit(add(d, e, a * half)))));
  let off = 0, up = 0, veer = 0.16 * q.n();
  for (let i = 0; i <= N; i++) {
    const a = half * (2 * i / N - 1);
    veer = 0.7 * veer + 0.14 * q.n(); off += veer; up += 0.06 * q.n();
    spine.push(add(add(add([0, 0, 0], d, r * (Math.cos(a) + up)), e, r * Math.sin(a) * 1.15), f, r * off));
  }
  for (let k = 2 + Math.floor(2.5 * q.u()); k > 0; k--) {
    const from = Math.floor(q.u() * 4), to = Math.min(N, from + 3 + Math.floor(q.u() * 4)), thick = w * q.ln(0.8, 0.45), at: V3[] = [], rad: number[] = [], den: number[] = [];
    let x = 1.6 * q.n(), y = 1.6 * q.n();
    for (let i = from; i <= to; i++) {
      const end = Math.sin(Math.PI * (i - from + 0.35) / (to - from + 0.7)) ** 0.7;
      x += 1.1 * q.n(); y += 1.1 * q.n();
      at.push(add(add(spine[i]!, f, w * x), d, w * y)); rad.push(thick * (0.2 + 0.8 * end) * q.ln(1, 0.45)); den.push(n0 * end * q.ln(1, 0.5));
    }
    out.push(chain(at, rad, den));
  }
  for (let k = q.count(1.6); k > 0; k--) {
    const i = 1 + Math.floor(q.u() * (N - 2)), way = unit(add(add(unit(add(spine[i + 1]!, spine[i]!, -1)), f, q.in(-1.5, 1.5)), d, 0.6 * q.n())), l = r * q.in(0.15, 0.5), t = w * q.in(0.3, 0.8);
    const m = add(add(spine[i]!, way, 0.5 * l), q.dir(), 0.16 * l), z = add(add(spine[i]!, way, l), q.dir(), 0.28 * l);
    out.push(chain([spine[i]!, m, z], [t, 0.8 * t, 0.35 * t], [n0, 0.6 * n0, 0.2 * n0]));
  }
  return out;
}

/** The crafted gas of one region: the same seed, cluster and front always give the same pieces. */
export function craftGas(s: CraftSite): CraftedGas {
  const q = new Draw(s.seed, s.key), R = s.meanR, pieces: Piece[] = [];
  let left = CRAFT_SEGMENTS;
  const put = (kind: PieceKind, segments: Segment[]) => {
    if (pieces.length >= CRAFT_PIECES || segments.length > left) return;
    left -= segments.length;
    const r = segments.reduce((a, c) => a + Math.max(c.ra, c.rb), 0) / segments.length;
    const c: V3 = [0, 0, 0];
    for (const g of segments) for (let a = 0; a < 3; a++) c[a]! += (g.a[a]! + g.b[a]!) / (2 * segments.length);
    const torn = kind === 'lane', fold = r * (torn ? q.in(1.1, 1.8) : q.in(0.42, 0.75)), period = (torn ? 17 : 11) * r * q.in(0.8, 1.3);
    const reach = Math.max(...segments.flatMap(g => [len(add(g.a, c, -1)) + 2 * g.ra, len(add(g.b, c, -1)) + 2 * g.rb])) + 1.6 * fold;
    pieces.push({ kind, segments, centre: c, reach, period, fold, phase: [q.u(), q.u(), q.u()], rough: torn ? 1.7 : 1 });
  };
  /** A direction with an ordinary wall, not a hollow and not an open side: the best of a few. */
  const wall = () => {
    let best = q.dir(), miss = Infinity;
    for (let i = 0; i < 5; i++) { const d = q.dir(), m = Math.abs(Math.log(s.front(d) / (0.85 * R))); if (m < miss) { best = d; miss = m; } }
    return best;
  };
  // Trunks come in families on one stretch of wall; most are short.
  const homes: V3[] = [], families = 1 + q.count(1.5);
  const size = (l: number) => l * q.ln(0.15, 0.3);
  /** Nearest wall round a direction: a trunk must stand clear of its neighbours. */
  const near = (d: V3) => { const e = q.side(d), f = cross(d, e); let r = s.front(d); for (const [a, b] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]] as const) r = Math.min(r, s.front(unit(add(add(d, e, a), f, b)))); return r; };
  for (let g = 0; g < families; g++) {
    const home = wall(), members = 1 + q.count(1.5), long = Math.min(R * q.ln(0.4, 0.4), q.ln(7.5, 0.4));
    homes.push(home);
    for (let m = 0; m < members; m++) {
      const d = m ? unit(add(add(home, q.side(home), 0.2 * q.n()), q.side(home), 0.08 * q.n())) : home, F = near(d), L = Math.min(long * (m ? q.in(0.25, 0.95) : 1), 0.68 * F);
      put('pillar', trunk(q, d, F, L, size(L), q.ln(15000, 0.45), 0.1 * q.u(), 0, Math.floor(3 * q.u()), q.u() < 0.35 ? 1 : 0));
    }
  }
  // One wilder shape in about half the regions.
  const wild = q.u();
  if (wild < 0.2) {
    const d = wall(), F = near(d), L = Math.min(F * q.in(0.4, 0.7), q.in(7, 13));
    put('tower', trunk(q, d, F, L, size(L) * 1.1, q.ln(15000, 0.4), q.in(0.14, 0.3), q.in(-0.6, 0.6), 4, 2));
  } else if (wild < 0.38) {
    const d = wall(), F = near(d), L = Math.min(F * q.in(0.25, 0.5), q.in(5, 9));
    put('hook', trunk(q, d, F, L, size(L) * 1.2, q.ln(14000, 0.4), 0.08, (q.u() < 0.5 ? -1 : 1) * q.in(0.7, 1.3), 3, 0));
  } else if (wild < 0.5) {
    const d = wall(), e = q.side(d), F = s.front(d), w = q.in(0.18, 0.4), h = F * q.in(0.15, 0.4), r = Math.min(F, 14) * q.ln(0.02, 0.3), n = q.ln(24000, 0.4), at: V3[] = [];
    for (let i = 0; i <= 7; i++) { const a = Math.PI * i / 7; at.push(add(add(add([0, 0, 0], d, F * 1.05 - h * Math.sin(a) * q.in(0.85, 1.15)), e, -w * F * Math.cos(a) * q.in(0.9, 1.1)), cross(d, e), 0.05 * F * q.n())); }
    put('arch', chain(at, at.map((_, i) => r * (1 + 1.8 * Math.abs(i / 3.5 - 1) ** 3) * q.in(0.6, 1.4)), at.map(() => n * q.in(0.6, 1.4))));
  }
  for (let k = q.count(1.1); k > 0; k--) for (const g of lane(q, R, s.front)) put('lane', g);
  // Loose globules: what is left of clumps the front has passed, near the trunks more often than not.
  for (let k = q.count(1.8); k > 0; k--) {
    const d = q.u() < 0.55 ? unit(add(homes[Math.floor(q.u() * homes.length)]!, q.dir(), 0.35)) : q.dir(), r = q.ln(0.022, 0.5) * Math.min(R, 9);
    put('comet', globule(q, d.map(x => x * s.front(d) * q.in(0.35, 0.85)) as V3, r, q.ln(45000, 0.5), q.in(4, 13)));
  }
  for (let k = q.count(4.5); k > 0; k--) {
    const d = q.u() < 0.5 ? unit(add(homes[Math.floor(q.u() * homes.length)]!, q.dir(), 0.45)) : q.dir(), r = q.ln(0.012, 0.6) * Math.min(R, 9), t = q.in(0.4, 1.02);
    put('globule', globule(q, d.map(x => x * s.front(d) * t) as V3, r, q.ln(60000, 0.5), 0));
  }
  const made = { pieces, hydrogen: 0, share: 0 };
  // Too little gas for them all: the heaviest get thinner first, and go only when they would turn to mist.
  const each = pieces.map(p => ({ p, m: pieceHydrogen(p), thin: 1 }));
  let total = each.reduce((a, x) => a + x.m, 0);
  while (total > MOST * s.swept && pieces.length > 1) {
    const i = each.reduce((b, y, k) => y.m > each[b]!.m ? k : b, 0), x = each[i]!;
    if (x.thin > THINNEST) {
      for (const g of x.p.segments) { g.na *= 0.8; g.nb *= 0.8; }
      total -= 0.2 * x.m; x.m *= 0.8; x.thin *= 0.8;
    } else { total -= x.m; each.splice(i, 1); pieces.splice(pieces.indexOf(x.p), 1); }
  }
  const thin = Math.min(1, MOST * s.swept / Math.max(total, 1e-9));
  if (thin < 1) for (const p of pieces) for (const g of p.segments) { g.na *= thin; g.nb *= thin; }
  made.hydrogen = thin * total; made.share = made.hydrogen / Math.max(s.swept, 1e-9);
  return made;
}

/**
 * Hydrogen of one piece, H per cm^3 x pc^3, by cells of its smooth shape: the folds
 * move gas without making any and the roughness has unit mean.
 */
export function pieceHydrogen(p: Piece, cells = 6000) {
  const smoothPiece: CraftedGas = { pieces: [{ ...p, fold: 0 }], hydrogen: 0, share: 0 }, flat = () => ZERO, out: CraftSample = { n: 0, radius: 1, gap: 0 };
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  let r = 1e9;
  for (const s of p.segments) { r = Math.min(r, s.ra, s.rb); for (let a = 0; a < 3; a++) for (const [e, w] of [[s.a, s.ra], [s.b, s.rb]] as const) { lo[a] = Math.min(lo[a]!, e[a]! - 1.6 * w); hi[a] = Math.max(hi[a]!, e[a]! + 1.6 * w); } }
  const vol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]), h = Math.max(0.6 * r, Math.cbrt(vol / cells));
  const n = lo.map((l, a) => Math.max(1, Math.ceil((hi[a]! - l) / h))), cell = lo.map((l, a) => (hi[a]! - l) / n[a]!);
  // The unit-mean roughness is undone here: flat() gives e^(-sigma^2 / 2) in all.
  const undo = Math.exp(0.5 * p.rough ** 2 * (CRAFT_ROUGH[0] ** 2 + CRAFT_ROUGH[1] ** 2));
  let sum = 0;
  for (let k = 0; k < n[2]!; k++) for (let j = 0; j < n[1]!; j++) for (let i = 0; i < n[0]!; i++)
    sum += craftDensity(smoothPiece, flat, [lo[0] + (i + 0.5) * cell[0]!, lo[1] + (j + 0.5) * cell[1]!, lo[2] + (k + 0.5) * cell[2]!], 0, out).n;
  return sum * undo * cell[0]! * cell[1]! * cell[2]!;
}
const ZERO = [0, 0, 0, 0];
