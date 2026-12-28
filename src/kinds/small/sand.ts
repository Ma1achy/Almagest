import { noteFault } from '../../core/spawn';
import { broken, failed, succeeded, type Result } from '../../core/result';
/**
 * A bed of sand, one geometry down to the last nanometres (draw/grain.h and draw/sand.cpp of cloud/inner-zoom, line by line). Every grain is a function of its cell and the bed's seed; a bed is
 * a seed and shares of minerals, so any beach has one (bed.ts). um, from the address: the top of one clear quartz grain near the middle.
 */
import { direction, faceOf } from '../../core/math/cube';
import type { Bed } from '../../makers/made/small/ladder';
import type { SmallThing } from '../../makers/made/small/thing';
import { hash } from './noise';
import { add, ball, basis, cross, dot, fbm, len, noise, scale, smax, smooth, turn, u01, unit, type Vector3 } from './view/z';

const { abs, atan, ceil, cos, exp, floor, log, max, min, PI, sin, sqrt } = Math;
export const OLD_BED: Bed = { seed: 11, share: [0.8, 0.09, 0.045, 0.03, 0.025, 0.01] };
const QUARTZ = 0, SHELL = 3;
export const sandLayout = { CELL: 400, GRID: 220, PLANES: 13 } as const;
const { CELL, GRID, PLANES } = sandLayout;
type M = readonly [Vector3, Vector3, Vector3];
const on = (R: M, p: Vector3): Vector3 => [dot(R[0], p), dot(R[1], p), dot(R[2], p)], back = (R: M, p: Vector3): Vector3 => [R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2], R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2], R[0][2] * p[0] + R[1][2] * p[1] + R[2][2] * p[2]];
const over = (a: Vector3, b: Vector3): Vector3 => [a[0] / b[0], a[1] / b[1], a[2] / b[2]];

export interface Grain { c: Vector3; R: M; r: number; ax: Vector3; id: number; kind: number; milk: number; pn: Vector3[]; pd: number[]; round: number; dc: Vector3[]; dr: number[]; drib: Vector3[] }
export function grainOf(id: number, r: number, c: Vector3, bed: Bed): Grain {
  const h = id, e = u01(hash(h, 11)), f = u01(hash(h, 12)), m = u01(hash(h, 13)), q = u01(hash(h, 14));
  let kind = 0, sum = bed.share[0]; while (kind < 5 && m >= sum) sum += bed.share[++kind]!;
  const g: Grain = { c, R: turn(h), r, ax: [1.08, 1 - 0.16 * e, 0.94 - 0.24 * f], id, kind, milk: 0, pn: [], pd: [], round: 0.10 + 0.26 * u01(hash(h, 17)), dc: [], dr: [], drib: [] };
  if (kind === QUARTZ) g.milk = q < 0.5 ? 0.0006 : q < 0.8 ? 0.006 : 0.03;
  if (kind === SHELL) g.ax = [1.15, 1, 0.32];
  for (let a = 0; a < PLANES; a++) {
    const z = 1 - 2 * (a + 0.5) / PLANES, ph = a * 2.399963 + u01(hash(h, 20, a)), k = sqrt(1 - z * z);
    g.pn.push(unit(add([k * cos(ph), k * sin(ph), z], ball(u01(hash(h, 21, a)), u01(hash(h, 22, a))), 0.55))); g.pd.push(0.70 + 0.24 * u01(hash(h, 23, a)));
  }
  for (let a = 0, nd = floor(u01(hash(h, 30)) * 5); a < nd; a++) {
    const n = ball(u01(hash(h, 31, a)), u01(hash(h, 32, a))), R = 0.35 + 0.8 * u01(hash(h, 33, a)), dep = 0.03 + 0.10 * u01(hash(h, 34, a)), o = ball(u01(hash(h, 35, a)), u01(hash(h, 36, a)));
    g.dr.push(R); g.dc.push(scale(n, 0.80 + R - dep)); g.drib.push(add(scale(n, 0.8), unit(add(o, n, -dot(o, n))), R * 0.35));
  }
  return g;
}

function topOf(x: number, y: number, s: number): number {
  let u = (x * 0.42 + y) / 27000 + 0.55 * noise([x / 42000, y / 30000, 0], s + 5) + 0.10 * noise([x / 9000, y / 9000, 1], s + 8); u -= floor(u);
  let w = u < 0.68 ? u / 0.68 : (1 - u) / 0.32; w = w * w * (3 - 2 * w);
  return 3000 * w * (0.65 + 0.5 * noise([x / 36000, y / 40000, 3], s + 6)) + 420 * noise([x / 3400, y / 3400, 0], s + 7);
}
const word = (h: number, v: number): number => { h = Math.imul(h ^ v, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return h ^ (h >>> 16); }, last = (h: number): number => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const hashPair = (a: number, b: number) => last(word(word(0x9e3779b9 | 0, a), b)), cellHash = (a: number, b: number, c: number, d: number) => last(word(word(word(word(0x9e3779b9 | 0, a), b), c), d));
interface Seat { x: number; y: number; z: number; w: number; on: boolean }
class Seats {
  private readonly kept = new Map<number, Seat[]>(); private readonly s: number;
  constructor(private readonly seed: number) { this.s = (seed - OLD_BED.seed) * 101; }
  top(x: number, y: number) { return topOf(x, y, this.s); }
  private column(i: number, j: number): Seat[] {
    const key = (i + 32768) * 65536 + j + 32768; let col = this.kept.get(key); if (!col) { if (this.kept.size > 40000) this.kept.clear(); this.kept.set(key, col = []); }
    return col;
  }
  at(i: number, j: number, k: number): Seat { return this.column(i, j)[k + 64] ??= this.make(i, j, k); }
  private make(i: number, j: number, k: number): Seat {
    const h = word(word(word(word(0x9e3779b9 | 0, this.seed), i), j), k), u = (n: number) => u01(last(word(h, n))), x = (i + 0.5 + 0.9 * (u(1) - 0.5)) * CELL, y = (j + 0.5 + 0.9 * (u(2) - 0.5)) * CELL, z = (k + 0.5 + 0.9 * (u(3) - 0.5)) * CELL;
    return { x, y, z, w: exp(0.32 * (u(4) + u(5) + u(6) - 1.5) * 2), on: z < this.top(x, y) };
  }
  private readonly round: Seat[][] = []; private mid = '';
  /** Radius of the grain of a cell, 0: none. */
  radius(i: number, j: number, k: number): number {
    const s = this.at(i, j, k); if (!s.on) return 0; let r = 1e9;
    const mid = `${i},${j}`; if (mid !== this.mid) { this.mid = mid; for (let a = -2, n = 0; a <= 2; a++) for (let b = -2; b <= 2; b++) this.round[n++] = this.column(i + a, j + b); }
    for (let n = 0; n < 25; n++) { const col = this.round[n]!; for (let c = -2; c <= 2; c++) { if (n === 12 && !c) continue; const q = col[k + c + 64] ??= this.make(i + Math.trunc(n / 5) - 2, j + n % 5 - 2, k + c); if (!q.on) continue; const x = q.x - s.x, y = q.y - s.y, z = q.z - s.z; r = min(r, sqrt(x * x + y * y + z * z) * s.w / (s.w + q.w)); } }
    r = min(r * 1.12, 330); return r < 45 ? 0 : r;
  }
  grain(i: number, j: number, k: number, bed: Bed): Grain | null { const r = this.radius(i, j, k); if (!r) return null; const s = this.at(i, j, k); return grainOf(hash(this.seed, i, j, k, 9) | 0, r, [s.x, s.y, s.z], bed); }
}


/** Small things that sit in cells on the skin: V-shaped blows (0), etch pits (1), chips that stick (2). `q`, um, on the grain's own axes; `n`: the way out there. */
function marks(q: Vector3, n: Vector3, size: number, share: number, deep: number, s: number, form: number, fp: number): number {
  const vis = smooth(1, 3.5, size / fp); if (vis <= 0) return 0;
  const cx = floor(q[0] / size - 0.5), cy = floor(q[1] / size - 0.5), cz = floor(q[2] / size - 0.5), n0 = n[0], n1 = n[1], n2 = n[2], up = abs(n2) < 0.9, tl = 1 / (up ? sqrt(n0 * n0 + n1 * n1) : sqrt(n1 * n1 + n2 * n2)); let out = 0;
  const t0 = up ? -n1 * tl : 0, t1 = up ? n0 * tl : -n2 * tl, t2 = up ? 0 : n1 * tl, w0 = n1 * t2 - n2 * t1, w1 = n2 * t0 - n0 * t2, w2 = n0 * t1 - n1 * t0;
  for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) for (let d = 0; d <= 1; d++) {
    const i = cx + a, j = cy + b, k = cz + d, h = cellHash(i, j, k, s); if (u01(h) > share) continue;
    let ex = q[0] - (i + u01(hashPair(h, 1))) * size, ey = q[1] - (j + u01(hashPair(h, 2))) * size, ez = q[2] - (k + u01(hashPair(h, 3))) * size; const z = ex * n0 + ey * n1 + ez * n2; if (abs(z) > 0.5 * size) continue;
    ex -= n0 * z; ey -= n1 * z; ez -= n2 * z;
    const x = ex * t0 + ey * t1 + ez * t2, y = ex * w0 + ey * w1 + ez * w2, r = size * (0.12 + 0.24 * u01(hashPair(h, 4))), fade = smooth(0.5, 0.3, abs(z) / size), an = form === 1 ? 0 : 2 * PI * u01(hashPair(h, 5)), X = x * cos(an) + y * sin(an), Y = y * cos(an) - x * sin(an);
    if (form === 0) { const u = max(abs(X) * 1.9 + Y, -Y) / r; if (u < 1) out -= fade * deep * r * (1 - u) * (0.5 + 0.5 * smooth(-0.7, 0.8, Y / r)); }
    if (form === 1) { const u = max(max(X * 0.866 + Y * 0.5, -X * 0.866 + Y * 0.5), -Y) / (r * 0.6); if (u < 1) out -= fade * deep * r * min(1 - u, 0.55); }
    if (form === 2) { let u = max(abs(X) / r, abs(Y) / (r * (0.4 + 0.6 * u01(hashPair(h, 6))))); u = max(u, (abs(X) + abs(Y) * 1.2) / (r * 1.35)); if (u < 1) out += fade * deep * r * smooth(1, 0.82, u) * (1 + 0.5 * X / r); }
  }
  return vis * out;
}
/** Trains of ledges of the crystal: risers of 90, 21 and 4 nm. The last step, one sheet of atoms, is made by the atoms themselves. */
const RISE = [0.09, 0.021, 0.0042] as const;
export interface Sand { bed: Bed; field: number; ids: Int32Array<ArrayBuffer>;   balls: Float64Array<ArrayBuffer>; target: number;   axis: Vector3;   org: Vector3; lo: Vector3;   cell: number; n: Vector3; from: Uint32Array<ArrayBuffer>; list: Uint32Array<ArrayBuffer> }
const kept = new Map<string, Grain>();
export function grain(s: Sand, i: number): Grain {
  const key = `${s.bed.seed}|${s.bed.share}|${s.ids[i]}`; let g = kept.get(key);
  if (!g) { if (kept.size > 20000) kept.clear(); kept.set(key, g = grainOf(s.ids[i]!, s.balls[4 * i + 3]!, [s.balls[4 * i]!, s.balls[4 * i + 1]!, s.balls[4 * i + 2]!], s.bed)); }
  return g;
}
/** Height of the skin over the plain form, um. `axis`: the ledges stand across it. */
function skin(g: Grain, l: Vector3, p: Vector3, fp: number, axis: Vector3): number {
  const q = on(g.R, add(p, g.c, -1)), n = unit(over(l, g.ax)), k = 0.5 + 0.5 * noise(scale(q, 1 / 95), g.id ^ 31), worn = smooth(0.25, 0.75, k);
  let h = g.r * 0.035 * fbm(q, g.r * 0.9, g.r * 0.2, 1, fp, g.id ^ 1) + 0.42 * (1 - 0.75 * worn) * fbm(q, 24, 0.9, 1.05, fp, g.id ^ 2), stuck = 0;
  if (fp < 9) h += 0.5 * marks(q, n, 17, 0.5, 0.30, g.id ^ 41, 0, fp) + marks(q, n, 7, 0.32 * (1.2 - worn), 0.32, g.id ^ 42, 0, fp);
  if (fp < 2) stuck = marks(q, n, 9, 0.10, 0.30, g.id ^ 43, 2, fp) + marks(q, n, 3.1, 0.16 * k, 0.5, g.id ^ 44, 2, fp);
  if (fp < 0.3) { h += marks(q, n, 0.85, 0.30 * worn + 0.05, 0.16, g.id ^ 45, 1, fp) + marks(q, n, 0.33, 0.22 * worn, 0.10, g.id ^ 46, 1, fp); stuck += marks(q, n, 0.9, 0.06, 0.45, g.id ^ 47, 2, fp); h += 0.0045 * fbm(q, 0.9, 0.02, 1.25, fp, g.id ^ 3); }
  if (stuck > 0) return h + stuck;
  if (fp < 0.06) {
    const z = dot(p, axis);
    RISE.forEach((H, a) => { const w = (a < 2 ? smooth(H * 26, H * 9, fp) : smooth(H * 0.28, H * 0.09, fp)) * 0.9; if (w <= 0) return; const s = z / H + 0.7 * noise(scale(q, 1 / (H * 260)), g.id ^ (60 + a)) + 0.10 * noise(scale(q, 1 / (H * 40)), g.id ^ (70 + a)), f = s - floor(s); h -= w * H * 0.5 * (f < 0.9 ? f / 0.9 : (1 - f) / 0.1); });
  }
  return h;
}
/** Under 0 in the solid. `fp`: size of a pixel there, um. Not a true distance; its slope stays under 1.35. */
export function solid(g: Grain, p: Vector3, fp: number, axis: Vector3): number {
  const { R, ax, pn, pd, round, r } = g, x = p[0] - g.c[0], y = p[1] - g.c[1], z = p[2] - g.c[2], lx = (R[0][0] * x + R[0][1] * y + R[0][2] * z) / ax[0] / r, ly = (R[1][0] * x + R[1][1] * y + R[1][2] * z) / ax[1] / r, lz = (R[2][0] * x + R[2][1] * y + R[2][2] * z) / ax[2] / r;
  let d = -1e9; for (let a = 0; a < PLANES; a++) { const n = pn[a]!, q = n[0] * lx + n[1] * ly + n[2] * lz - pd[a]!, h = round - abs(d - q); d = (d > q ? d : q) + (h > 0 ? h * h / round * 0.25 : 0); }
  const wide = r * ax[2]; if (d > 0.35) return d * wide;
  const l: Vector3 = [lx, ly, lz];
  for (let a = 0; a < g.dc.length; a++) { let q = g.dr[a]! - len(add(l, g.dc[a]!, -1)); if (q > -0.25) { const ra = len(add(l, g.drib[a]!, -1)); if (fp < 4) q += smooth(4, 1.2, fp) * (0.10 + 0.35 * ra) * (1.1 / r) * (abs(sin(ra * r / 7.5 + 1.4 * noise(scale(l, 3), g.id ^ 8))) - 0.5); d = smax(d, q, 9 / r); } }
  const far = d * wide, B = 0.075 * r + 2; if (far > 1.6 * B) return far - B; if (far < -1.6 * B) return far + B;
  return far - skin(g, l, p, fp, axis);
}
export const crystal = (g: Grain): M => turn(hash(g.id, 900) | 0);
const lim = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
function climb(g: Grain, p: Vector3, n: Vector3, w: number, fp: number, steps: number, axis: Vector3): Vector3 {
  const [t, b] = basis(n), high = (q: Vector3) => { let m = 0; for (let i = 0; i < 9; i++) m -= lim(solid(g, add(q, n, m), fp, axis), -w * 3, w * 3); return m; }; let s = w;
  for (let i = 0; i < 40; i++) p = add(p, n, -solid(g, p, fp, axis));
  for (let i = 0; i < steps; i++) { let up = false; for (let a = 0; a < 8; a++) { const q = add(add(p, t, s * cos(a * PI / 4)), b, s * sin(a * PI / 4)), k = high(q); if (k > 1e-13) { p = add(q, n, k); up = true; break; } } if (!up) s *= 0.5; }
  return p;
}


interface Goal { axis: Vector3; T: Grain;   p: Vector3 }
const goals = new Map<string, Goal>(), roads = new Map<string, { axis: Vector3; org: Vector3; id: number }>(), COARSE = [8, 3], FINE = [1, 0.3, 0.1, 0.03, 0.01, 0.003];
const climbed = (T: Grain, n: Vector3, p: Vector3, fps: readonly number[]) => fps.reduce((q, fp) => climb(T, q, n, fp * 3, fp, 60, n), p);
export type SandFault = { kind: 'quartz'; seed: number };
export function goal(bed: Bed): Result<Goal, SandFault> {
  if (!bed.share[QUARTZ]) return failed({ kind: 'quartz', seed: bed.seed });
  const key = JSON.stringify(bed), had = goals.get(key); if (had) return succeeded(had);
  const S = new Seats(bed.seed), done = new Set<number>();
  for (let R = 3; R <= 60; R += 3) {
    const all: { T: Grain; score: number }[] = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -8; k <= 4; k++) {
      const g = S.grain(i, j, k, bed); if (!g || g.kind !== QUARTZ || g.milk > 0.01 || g.r < 190 || done.has(g.id)) continue;
      const high = g.c[2] + g.r - S.top(g.c[0], g.c[1]); if (high > -200) all.push({ T: g, score: high - 0.12 * len([g.c[0], g.c[1], 0]) });
    }
    for (const { T } of all.sort((a, b) => b.score - a.score)) {
      done.add(T.id); const X = crystal(T); let best = -2, n: Vector3 = [0, 0, 1];
      for (let s = 0; s < 6; s++) for (const sg of [-1, 1]) { const a = s * PI / 3, th = atan(5.405 / 4.913 * 2 / sqrt(3)), w = back(X, [sin(th) * cos(a), sin(th) * sin(a), sg * cos(th)]); if (w[2] > best) { best = w[2]; n = w; } }
      const p = climbed(T, n, add(add(T.c, n, T.r * 0.5), n, T.r * 0.4), COARSE); if (!seen(S, bed, T, n, p)) continue;
      const out = { axis: n, T, p }; goals.set(key, out); return succeeded(out);
    }
  }
  return failed({ kind: 'quartz', seed: bed.seed });
}
function seen(S: Seats, bed: Bed, T: Grain, n: Vector3, p: Vector3): boolean {
  if (abs(solid(T, p, 3, n)) > 0.5 || len(add(p, T.c, -1)) > 1.13 * T.r) return false;
  const free = (g: Grain, from: number) => { for (let t = from; t < 1200;) { const f = solid(g, add(p, n, t), 3, n); if (f < 1) return false; t += max(f * 0.72, 2); } return true; }, I = p.map(x => floor(x / CELL));
  if (!free(T, 6)) return false;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -2; k <= 3; k++) { const g = S.grain(I[0]! + i, I[1]! + j, I[2]! + k, bed); if (!g || g.id === T.id) continue; const e = add(g.c, p, -1), t = max(dot(e, n), 0); if (len(add(e, n, -t)) < g.r * 1.17 && !free(g, max(0, t - g.r * 1.2))) return false; }
  return true;
}
/** The highest place of that face, um. */
export function address(bed: Bed): Result<{ axis: Vector3; org: Vector3; id: number }, SandFault> {
  const key = JSON.stringify(bed), had = roads.get(key); if (had) return succeeded(had);
  const target = goal(bed);
  if (!target.ok) return target;
  const { axis, T, p } = target.value, out = { axis, org: climbed(T, axis, p, FINE), id: T.id }; roads.set(key, out); return succeeded(out);
}
/** The bed about the address, for a view `field` um wide. */
export function lay(bed: Bed, field: number): Sand {
  const location = address(bed);
  if (!location.ok) return broken(`No quartz in placed sand ${location.error.seed}`, RangeError);
  const { axis, org, id } = location.value, S = new Seats(bed.seed), need = max(field * 0.82, 1600), R = ceil(need / CELL) + 2, I0 = floor(org[0] / CELL), J0 = floor(org[1] / CELL), ids: number[] = [], balls: number[] = []; let target = -1;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const I = I0 + i, J = J0 + j, z = floor(S.top((I + 0.5) * CELL, (J + 0.5) * CELL) / CELL);
    for (let k = z + 2; k >= z - (field > 60000 ? 3 : 6); k--) { const r = S.radius(I, J, k); if (!r) continue; const s = S.at(I, J, k), h = hash(bed.seed, I, J, k, 9) | 0; if (h === id) target = ids.length; ids.push(h); balls.push(s.x - org[0], s.y - org[1], s.z - org[2], r); }
  }
  const G = field > 60000 ? 2 * GRID : GRID;
  const N = ids.length, lo: Vector3 = [1e18, 1e18, 1e18], hi: Vector3 = [-1e18, -1e18, -1e18];
  for (let g = 0; g < N; g++) for (let a = 0; a < 3; a++) { lo[a] = min(lo[a]!, balls[4 * g + a]! - balls[4 * g + 3]! * 1.17); hi[a] = max(hi[a]!, balls[4 * g + a]! + balls[4 * g + 3]! * 1.17); }
  const n = [0, 1, 2].map(a => Math.trunc((hi[a]! - lo[a]!) / G) + 1) as Vector3, from = new Uint32Array(n[0] * n[1] * n[2] + 1);
  const each = (f: (cell: number, g: number) => void) => { for (let g = 0; g < N; g++) {
    const c: Vector3 = [balls[4 * g]!, balls[4 * g + 1]!, balls[4 * g + 2]!], q = balls[4 * g + 3]! * 1.16, a = [0, 1, 2].map(i => max(0, Math.trunc((c[i]! - q - lo[i]!) / G))), b = [0, 1, 2].map(i => min(n[i]! - 1, Math.trunc((c[i]! + q - lo[i]!) / G)));
    for (let z = a[2]!; z <= b[2]!; z++) for (let y = a[1]!; y <= b[1]!; y++) for (let x = a[0]!; x <= b[0]!; x++) if (len([lo[0] + (x + 0.5) * G - c[0], lo[1] + (y + 0.5) * G - c[1], lo[2] + (z + 0.5) * G - c[2]]) < q + G * 0.87) f((z * n[1] + y) * n[0] + x, g);
  } };
  each(c => { from[c + 1]!++; }); for (let i = 0; i + 1 < from.length; i++) from[i + 1]! += from[i]!;
  const list = new Uint32Array(from[from.length - 1]!), at = from.slice(0, -1); each((c, g) => { list[at[c]!++] = g; });
  return { bed, field, ids: Int32Array.from(ids), balls: Float64Array.from(balls), target, axis, org, lo, cell: G, n, from, list };
}

export interface Sight { back: Vector3; right: Vector3; up: Vector3; dist: number; px: number; sun: Vector3; sunCos: number; sunCol: Vector3 }
export function sight(s: Pick<Sand, 'axis' | 'field'>, W: number, o: { tilt?: number; high?: number; side?: number; film?: boolean } = {}): Sight {
  const F = s.field, wide = smooth(log(2000), log(60000), log(F)), far = o.film ? 0 : wide, N = unit(add(scale(s.axis, 1 - far), [-0.30, -0.52, 0.80], far)), up = unit(add([0, 1, 0], N, -N[1])), tilt = (o.tilt ?? 0) * PI / 180;
  const bk = unit(add(scale(N, cos(tilt)), up, -sin(tilt))), cu = unit(add(up, bk, -dot(up, bk))), sh0 = (o.high ?? 24) * PI / 180, sh = sh0 + (0.20 - sh0) * wide, sa = (o.side ?? 118) * PI / 180, sunCos = cos((F > 30000 ? 6 : 17) * PI / 180);
  return { back: bk, right: cross(cu, bk), up: cu, dist: F * (o.film ? 14 : 2.2), px: F / W, sun: [cos(sh) * cos(sa), cos(sh) * sin(sa), sin(sh)], sunCos, sunCol: scale([1, 0.84, 0.64], 1.15 / (1 - sunCos)) };
}
/** Height along the summit's axis, nm, for the probe; its middle at `cx`, `cy`, um. `only`: at these pixels. */
export function heights(s: Sand, W: number, H: number, cx = 0, cy = 0, only?: readonly (readonly [number, number])[]): Float64Array<ArrayBuffer> {
  const w = sight(s, W), g = grain(s, s.target), px = w.px, at = (x: number, y: number) => { const q = add(scale(w.right, cx + (x + 0.5 - W * 0.5) * px), w.up, cy + (H * 0.5 - y - 0.5) * px); let m = 0; for (let i = 0; i < 14; i++) m -= lim(solid(g, add(q, w.back, m), px, s.axis), -0.3 * s.field, 0.3 * s.field); return m * 1e3; };
  if (only) return Float64Array.from(only, ([x, y]) => at(x, y));
  return Float64Array.from({ length: W * H }, (_, i) => at(i % W, Math.floor(i / W)));
}

type V3 = readonly [number, number, number];
const unitV3 = (v: V3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export function sandAt(on: string, up: V3, bed: Bed = OLD_BED, aboveM = 0): Result<SmallThing, SandFault> {
  const target = goal(bed);
  if (!target.ok) return target;
  const u = unitV3(up), e = unit(cross(abs(u[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0], u)), n = cross(u, e), w = sight({ axis: target.value.axis, field: 1 }, 1, { film: true });
  const at = (v: readonly number[]): V3 => [e[0] * v[0]! + n[0] * v[1]! + u[0] * v[2]!, e[1] * v[0]! + n[1] * v[1]! + u[1] * v[2]!, e[2] * v[0]! + n[2] * v[1]! + u[2] * v[2]!];
  return succeeded<SmallThing>({ id: 'sand', on, up, aboveM, front: at(w.back), top: at(w.up), bed });
}
const netOf = (radiusM: number) => 2 ** Math.round(Math.log2(2 * radiusM / 0.25));
const seedOf = (seed: number, face: number, i: number, j: number) => hash(seed, face, i, j, 41) >>> 1;
export function sandIn(on: string, land: { seed: number }, radiusM: number, up: V3, bed: (seed: number) => Bed | null): SmallThing | null {
  const n = netOf(radiusM), { face, u, v } = faceOf(unitV3(up)), i = min(n - 1, floor((u + 1) / 2 * n)), j = min(n - 1, floor((v + 1) / 2 * n)), made = bed(seedOf(land.seed, face, i, j));
  return made && sandNamed(on, land, radiusM, `sand@${[face, i, j, ...made.share.map(x => Math.round(1e3 * x))].join('.')}`);
}
export function sandNamed(on: string, land: { seed: number }, radiusM: number, name: string): SmallThing | null {
  const p = /^sand@(\d+(?:\.\d+){8})$/.exec(name)?.[1]!.split('.').map(Number); if (!p) return null;
  const face = p[0]!, i = p[1]!, j = p[2]!, n = netOf(radiusM), s = p.slice(3);
  if (face > 5 || i >= n || j >= n || s.reduce((a, x) => a + x, 0) !== 1000) return null;
  const share: Bed['share'] = [s[0]! / 1e3, s[1]! / 1e3, s[2]! / 1e3, s[3]! / 1e3, s[4]! / 1e3, s[5]! / 1e3];
  const sand = sandAt(on, direction(face, 2 * (i + 0.5) / n - 1, 2 * (j + 0.5) / n - 1), { seed: seedOf(land.seed, face, i, j), share });
  if (!sand.ok) { noteFault(`No quartz in sand ${sand.error.seed}. Leaving it out.`); return null; }
  return { ...sand.value, name };
}
