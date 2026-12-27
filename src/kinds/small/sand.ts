/**
 * A bed of sand, one geometry down to the last nanometres (draw/grain.h and draw/sand.cpp of cloud/inner-zoom, line by line). Every grain is a function of its cell and the bed's seed; a bed is
 * a seed and shares of minerals, so any beach has one (bed.ts). um, from the address: the top of one clear quartz grain near the middle. `path` and `beam` are the twin of sand.wgsl, for tests.
 */
import { hash } from './noise';
import { Rng, add, ball, basis, cross, dot, fbm, len, noise, scale, smax, smooth, turn, u01, unit, type V } from './view/z';

const { abs, atan, ceil, cos, exp, floor, log, max, min, PI, sin, sqrt } = Math;
/** `share`: of quartz, feldspar, scraps of rock, shell, dark heavy mineral, garnet, by number; they sum to 1. */
export interface Bed { seed: number; share: readonly [number, number, number, number, number, number] }
/** That of the old pictures. */
export const OLD_BED: Bed = { seed: 11, share: [0.8, 0.09, 0.045, 0.03, 0.025, 0.01] };
export const QUARTZ = 0, FELDSPAR = 1, SCRAP = 2, SHELL = 3, DARK = 4, GARNET = 5;
const CELL = 400, GRID = 220, PLANES = 13;
type M = readonly [V, V, V];
const on = (R: M, p: V): V => [dot(R[0], p), dot(R[1], p), dot(R[2], p)], back = (R: M, p: V): V => [R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2], R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2], R[0][2] * p[0] + R[1][2] * p[1] + R[2][2] * p[2]];
const mul = (a: V, b: V): V => [a[0] * b[0], a[1] * b[1], a[2] * b[2]], over = (a: V, b: V): V => [a[0] / b[0], a[1] / b[1], a[2] / b[2]], mix3 = (a: V, b: V, t: number): V => add(a, add(b, a, -1), t);

export interface Grain { c: V; R: M; r: number; ax: V; id: number; kind: number; clear: boolean; n: number; rough: number; milk: number; se: number; ab: V; stain: V; pn: V[]; pd: number[]; round: number; dc: V[]; dr: number[]; drib: V[] }
/** All of a grain that follows from its own number, its size and its place. */
export function grainOf(id: number, r: number, c: V, bed: Bed): Grain {
  const h = id, e = u01(hash(h, 11)), f = u01(hash(h, 12)), m = u01(hash(h, 13)), q = u01(hash(h, 14)), w = u01(hash(h, 15));
  let kind = 0, sum = bed.share[0]; while (kind < 5 && m >= sum) sum += bed.share[++kind]!;
  const g: Grain = { c, R: turn(h), r, ax: [1.08, 1 - 0.16 * e, 0.94 - 0.24 * f], id, kind, clear: kind !== SCRAP && kind !== DARK, n: 1.54, rough: 0.1 + 0.28 * w, milk: 0, se: 1, ab: [0, 0, 0], stain: [1, 1, 1], pn: [], pd: [], round: 0.10 + 0.26 * u01(hash(h, 17)), dc: [], dr: [], drib: [] };
  if (kind === QUARTZ) { g.milk = q < 0.5 ? 0.0006 : q < 0.8 ? 0.006 : 0.03; g.ab = [0.00002, 0.00005, 0.00012]; const s = u01(hash(h, 16)) ** 3; g.stain = [1 - 0.012 * s, 1 - 0.09 * s, 1 - 0.24 * s]; }
  if (kind === FELDSPAR) { g.milk = 0.05; g.ab = q < 0.5 ? [0.0004, 0.0016, 0.0022] : [0.0005, 0.0007, 0.0011]; g.stain = [0.99, 0.97, 0.94]; }
  if (kind === SCRAP) { g.ab = mix3([0.22, 0.20, 0.18], [0.36, 0.25, 0.18], q); g.se = 1.04; }
  if (kind === SHELL) { g.milk = 0.06; g.n = 1.6; g.ab = [0.0004, 0.0008, 0.0013]; g.ax = [1.15, 1, 0.32]; g.se = 1.06; }
  if (kind === DARK) { g.ab = [0.03, 0.028, 0.03]; g.se = 1.22; g.rough = 0.15; }
  if (kind === GARNET) { g.n = 1.77; g.ab = [0.0012, 0.012, 0.009]; g.se = 1.15; }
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

/** Height of the bed: ripples of the wind, long back and steep front. */
function topOf(x: number, y: number, s: number): number {
  let u = (x * 0.42 + y) / 27000 + 0.55 * noise([x / 42000, y / 30000, 0], s + 5) + 0.10 * noise([x / 9000, y / 9000, 1], s + 8); u -= floor(u);
  let w = u < 0.68 ? u / 0.68 : (1 - u) / 0.32; w = w * w * (3 - 2 * w);
  return 3000 * w * (0.65 + 0.5 * noise([x / 36000, y / 40000, 3], s + 6)) + 420 * noise([x / 3400, y / 3400, 0], s + 7);
}
/** The one hash of two and of four words, without a list. */
const word = (h: number, v: number): number => { h = Math.imul(h ^ v, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return h ^ (h >>> 16); }, last = (h: number): number => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const hash2 = (a: number, b: number) => last(word(word(0x9e3779b9 | 0, a), b)), cellHash = (a: number, b: number, c: number, d: number) => last(word(word(word(word(0x9e3779b9 | 0, a), b), c), d));
interface Seat { x: number; y: number; z: number; w: number; on: boolean }
/** Where a cell's grain has its middle, and whether there is one. Kept by columns: each is asked for 125 times. */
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
    // The 25 columns about it stay at hand for the next cell of the same column.
    const mid = `${i},${j}`; if (mid !== this.mid) { this.mid = mid; for (let a = -2, n = 0; a <= 2; a++) for (let b = -2; b <= 2; b++) this.round[n++] = this.column(i + a, j + b); }
    for (let n = 0; n < 25; n++) { const col = this.round[n]!; for (let c = -2; c <= 2; c++) { if (n === 12 && !c) continue; const q = col[k + c + 64] ??= this.make(i + Math.trunc(n / 5) - 2, j + n % 5 - 2, k + c); if (!q.on) continue; const x = q.x - s.x, y = q.y - s.y, z = q.z - s.z; r = min(r, sqrt(x * x + y * y + z * z) * s.w / (s.w + q.w)); } }
    r = min(r * 1.12, 330); return r < 45 ? 0 : r;
  }
  grain(i: number, j: number, k: number, bed: Bed): Grain | null { const r = this.radius(i, j, k); if (!r) return null; const s = this.at(i, j, k); return grainOf(hash(this.seed, i, j, k, 9) | 0, r, [s.x, s.y, s.z], bed); }
}

const local = (g: Grain, p: V): V => scale(over(on(g.R, add(p, g.c, -1)), g.ax), 1 / g.r);
/** Small things that sit in cells on the skin: V-shaped blows (0), etch pits (1), chips that stick (2). `q`, um, on the grain's own axes; `n`: the way out there. */
function marks(q: V, n: V, size: number, share: number, deep: number, s: number, form: number, fp: number): number {
  const vis = smooth(1, 3.5, size / fp); if (vis <= 0) return 0;
  const cx = floor(q[0] / size - 0.5), cy = floor(q[1] / size - 0.5), cz = floor(q[2] / size - 0.5), n0 = n[0], n1 = n[1], n2 = n[2], up = abs(n2) < 0.9, tl = 1 / (up ? sqrt(n0 * n0 + n1 * n1) : sqrt(n1 * n1 + n2 * n2)); let out = 0;
  // Two ways across n (z.ts, basis), in plain numbers: this is asked for more often than anything else here.
  const t0 = up ? -n1 * tl : 0, t1 = up ? n0 * tl : -n2 * tl, t2 = up ? 0 : n1 * tl, w0 = n1 * t2 - n2 * t1, w1 = n2 * t0 - n0 * t2, w2 = n0 * t1 - n1 * t0;
  for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) for (let d = 0; d <= 1; d++) {
    const i = cx + a, j = cy + b, k = cz + d, h = cellHash(i, j, k, s); if (u01(h) > share) continue;
    let ex = q[0] - (i + u01(hash2(h, 1))) * size, ey = q[1] - (j + u01(hash2(h, 2))) * size, ez = q[2] - (k + u01(hash2(h, 3))) * size; const z = ex * n0 + ey * n1 + ez * n2; if (abs(z) > 0.5 * size) continue;
    ex -= n0 * z; ey -= n1 * z; ez -= n2 * z;
    const x = ex * t0 + ey * t1 + ez * t2, y = ex * w0 + ey * w1 + ez * w2, r = size * (0.12 + 0.24 * u01(hash2(h, 4))), fade = smooth(0.5, 0.3, abs(z) / size), an = form === 1 ? 0 : 2 * PI * u01(hash2(h, 5)), X = x * cos(an) + y * sin(an), Y = y * cos(an) - x * sin(an);
    if (form === 0) { const u = max(abs(X) * 1.9 + Y, -Y) / r; if (u < 1) out -= fade * deep * r * (1 - u) * (0.5 + 0.5 * smooth(-0.7, 0.8, Y / r)); }
    if (form === 1) { const u = max(max(X * 0.866 + Y * 0.5, -X * 0.866 + Y * 0.5), -Y) / (r * 0.6); if (u < 1) out -= fade * deep * r * min(1 - u, 0.55); }
    if (form === 2) { let u = max(abs(X) / r, abs(Y) / (r * (0.4 + 0.6 * u01(hash2(h, 6))))); u = max(u, (abs(X) + abs(Y) * 1.2) / (r * 1.35)); if (u < 1) out += fade * deep * r * smooth(1, 0.82, u) * (1 + 0.5 * X / r); }
  }
  return vis * out;
}
/** Trains of ledges of the crystal: risers of 90, 21 and 4 nm. The last step, one sheet of atoms, is made by the atoms themselves. */
const RISE = [0.09, 0.021, 0.0042] as const;
/** The sand near a view: its grains, a grid over them, and the grain the way goes to. */
export interface Sand { bed: Bed; field: number; ids: Int32Array<ArrayBuffer>; /** x, y, z, r of each grain. */ balls: Float64Array<ArrayBuffer>; target: number; /** The way its top faces, on the bed's axes: right, forward, up. */ axis: V; /** The address on the bed's own numbers. */ org: V; lo: V; /** Width of the grid's cells. */ cell: number; n: V; from: Uint32Array<ArrayBuffer>; list: Uint32Array<ArrayBuffer> }
const kept = new Map<string, Grain>();
export function grain(s: Sand, i: number): Grain {
  const key = `${s.bed.seed}|${s.bed.share}|${s.ids[i]}`; let g = kept.get(key);
  if (!g) { if (kept.size > 20000) kept.clear(); kept.set(key, g = grainOf(s.ids[i]!, s.balls[4 * i + 3]!, [s.balls[4 * i]!, s.balls[4 * i + 1]!, s.balls[4 * i + 2]!], s.bed)); }
  return g;
}
/** Height of the skin over the plain form, um. `axis`: the ledges stand across it. */
function skin(g: Grain, l: V, p: V, fp: number, axis: V): number {
  const q = on(g.R, add(p, g.c, -1)), n = unit(over(l, g.ax)), k = 0.5 + 0.5 * noise(scale(q, 1 / 95), g.id ^ 31), worn = smooth(0.25, 0.75, k);
  let h = g.r * 0.035 * fbm(q, g.r * 0.9, g.r * 0.2, 1, fp, g.id ^ 1) + 0.42 * (1 - 0.75 * worn) * fbm(q, 24, 0.9, 1.05, fp, g.id ^ 2), stuck = 0;
  if (fp < 9) h += 0.5 * marks(q, n, 17, 0.5, 0.30, g.id ^ 41, 0, fp) + marks(q, n, 7, 0.32 * (1.2 - worn), 0.32, g.id ^ 42, 0, fp);
  if (fp < 2) stuck = marks(q, n, 9, 0.10, 0.30, g.id ^ 43, 2, fp) + marks(q, n, 3.1, 0.16 * k, 0.5, g.id ^ 44, 2, fp);
  if (fp < 0.3) { h += marks(q, n, 0.85, 0.30 * worn + 0.05, 0.16, g.id ^ 45, 1, fp) + marks(q, n, 0.33, 0.22 * worn, 0.10, g.id ^ 46, 1, fp); stuck += marks(q, n, 0.9, 0.06, 0.45, g.id ^ 47, 2, fp); h += 0.0045 * fbm(q, 0.9, 0.02, 1.25, fp, g.id ^ 3); }
  // Chips are other stones: no ledges of this crystal run over them.
  if (stuck > 0) return h + stuck;
  if (fp < 0.06) {
    const z = dot(p, axis);
    RISE.forEach((H, a) => { const w = (a < 2 ? smooth(H * 26, H * 9, fp) : smooth(H * 0.28, H * 0.09, fp)) * 0.9; if (w <= 0) return; const s = z / H + 0.7 * noise(scale(q, 1 / (H * 260)), g.id ^ (60 + a)) + 0.10 * noise(scale(q, 1 / (H * 40)), g.id ^ (70 + a)), f = s - floor(s); h -= w * H * 0.5 * (f < 0.9 ? f / 0.9 : (1 - f) / 0.1); });
  }
  return h;
}
/** Under 0 in the solid. `fp`: size of a pixel there, um. Not a true distance; its slope stays under 1.35. */
export function solid(g: Grain, p: V, fp: number, axis: V): number {
  const { R, ax, pn, pd, round, r } = g, x = p[0] - g.c[0], y = p[1] - g.c[1], z = p[2] - g.c[2], lx = (R[0][0] * x + R[0][1] * y + R[0][2] * z) / ax[0] / r, ly = (R[1][0] * x + R[1][1] * y + R[1][2] * z) / ax[1] / r, lz = (R[2][0] * x + R[2][1] * y + R[2][2] * z) / ax[2] / r;
  let d = -1e9; for (let a = 0; a < PLANES; a++) { const n = pn[a]!, q = n[0] * lx + n[1] * ly + n[2] * lz - pd[a]!, h = round - abs(d - q); d = (d > q ? d : q) + (h > 0 ? h * h / round * 0.25 : 0); }
  const wide = r * ax[2]; if (d > 0.35) return d * wide;
  const l: V = [lx, ly, lz];
  for (let a = 0; a < g.dc.length; a++) { let q = g.dr[a]! - len(add(l, g.dc[a]!, -1)); if (q > -0.25) { const ra = len(add(l, g.drib[a]!, -1)); if (fp < 4) q += smooth(4, 1.2, fp) * (0.10 + 0.35 * ra) * (1.1 / r) * (abs(sin(ra * r / 7.5 + 1.4 * noise(scale(l, 3), g.id ^ 8))) - 0.5); d = smax(d, q, 9 / r); } }
  const far = d * wide, B = 0.075 * r + 2; if (far > 1.6 * B) return far - B; if (far < -1.6 * B) return far + B;
  return far - skin(g, l, p, fp, axis);
}
/** The crystal inside a quartz grain: rows are a, b, c on the bed's axes. */
export const crystal = (g: Grain): M => turn(hash(g.id, 900) | 0);
const lim = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
function climb(g: Grain, p: V, n: V, w: number, fp: number, steps: number, axis: V): V {
  const [t, b] = basis(n), high = (q: V) => { let m = 0; for (let i = 0; i < 9; i++) m -= lim(solid(g, add(q, n, m), fp, axis), -w * 3, w * 3); return m; }; let s = w;
  for (let i = 0; i < 40; i++) p = add(p, n, -solid(g, p, fp, axis));
  for (let i = 0; i < steps; i++) { let up = false; for (let a = 0; a < 8; a++) { const q = add(add(p, t, s * cos(a * PI / 4)), b, s * sin(a * PI / 4)), k = high(q); if (k > 1e-13) { p = add(q, n, k); up = true; break; } } if (!up) s *= 0.5; }
  return p;
}
function ballHit(c: V, r: number, o: V, d: V): [number, number] | null { const e = add(o, c, -1), R = r * 1.16, B = dot(e, d), C = dot(e, e) - R * R; let q = B * B - C; if (q < 0) return null; q = sqrt(q); return -B + q > 0 ? [max(-B - q, 0), -B + q] : null; }

interface Goal { axis: V; T: Grain; /** Its top as far as two coarse steps found it. */ p: V }
const goals = new Map<string, Goal>(), roads = new Map<string, { axis: V; org: V; id: number }>(), COARSE = [8, 3], FINE = [1, 0.3, 0.1, 0.03, 0.01, 0.003];
const climbed = (T: Grain, n: V, p: V, fps: readonly number[]) => fps.reduce((q, fp) => climb(T, q, n, fp * 3, fp, 60, n), p);
/**
 * The grain we go to: a clear quartz grain at the top near the middle, seen from above; and the way its rhomb face looks that points up most. The old program took the best of its places as it was;
 * in other beds that one can lie buried, or the climb can end beside it: then the next best is tried, and where quartz is rare one looks farther out.
 */
export function goal(bed: Bed): Goal {
  const key = JSON.stringify(bed), had = goals.get(key); if (had) return had;
  const S = new Seats(bed.seed), done = new Set<number>();
  for (let R = 3; R <= 60; R += 3) {
    const all: { T: Grain; score: number }[] = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -8; k <= 4; k++) {
      const g = S.grain(i, j, k, bed); if (!g || g.kind !== QUARTZ || g.milk > 0.01 || g.r < 190 || done.has(g.id)) continue;
      const high = g.c[2] + g.r - S.top(g.c[0], g.c[1]); if (high > -200) all.push({ T: g, score: high - 0.12 * len([g.c[0], g.c[1], 0]) });
    }
    for (const { T } of all.sort((a, b) => b.score - a.score)) {
      done.add(T.id); const X = crystal(T); let best = -2, n: V = [0, 0, 1];
      for (let s = 0; s < 6; s++) for (const sg of [-1, 1]) { const a = s * PI / 3, th = atan(5.405 / 4.913 * 2 / sqrt(3)), w = back(X, [sin(th) * cos(a), sin(th) * sin(a), sg * cos(th)]); if (w[2] > best) { best = w[2]; n = w; } }
      const p = climbed(T, n, add(add(T.c, n, T.r * 0.5), n, T.r * 0.4), COARSE); if (!seen(S, bed, T, n, p)) continue;
      const out = { axis: n, T, p }; goals.set(key, out); return out;
    }
  }
  throw new RangeError('No quartz in this sand');
}
/** Whether the place lies on the grain's skin and nothing stands over it, along the way one comes. */
function seen(S: Seats, bed: Bed, T: Grain, n: V, p: V): boolean {
  // Rays look for a grain within 1.16 of its radius only: a longer corner is cut off there.
  if (abs(solid(T, p, 3, n)) > 0.5 || len(add(p, T.c, -1)) > 1.13 * T.r) return false;
  const free = (g: Grain, from: number) => { for (let t = from; t < 1200;) { const f = solid(g, add(p, n, t), 3, n); if (f < 1) return false; t += max(f * 0.72, 2); } return true; }, I = p.map(x => floor(x / CELL));
  if (!free(T, 6)) return false;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -2; k <= 3; k++) { const g = S.grain(I[0]! + i, I[1]! + j, I[2]! + k, bed); if (!g || g.id === T.id) continue; const e = add(g.c, p, -1), t = max(dot(e, n), 0); if (len(add(e, n, -t)) < g.r * 1.17 && !free(g, max(0, t - g.r * 1.2))) return false; }
  return true;
}
/** The highest place of that face, um. */
export function address(bed: Bed): { axis: V; org: V; id: number } {
  const key = JSON.stringify(bed), had = roads.get(key); if (had) return had;
  const { axis, T, p } = goal(bed), out = { axis, org: climbed(T, axis, p, FINE), id: T.id }; roads.set(key, out); return out;
}
/** The bed about the address, for a view `field` um wide. */
export function lay(bed: Bed, field: number): Sand {
  const { axis, org, id } = address(bed), S = new Seats(bed.seed), need = max(field * 0.82, 1600), R = ceil(need / CELL) + 2, I0 = floor(org[0] / CELL), J0 = floor(org[1] / CELL), ids: number[] = [], balls: number[] = []; let target = -1;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const I = I0 + i, J = J0 + j, z = floor(S.top((I + 0.5) * CELL, (J + 0.5) * CELL) / CELL);
    for (let k = z + 2; k >= z - (field > 60000 ? 3 : 6); k--) { const r = S.radius(I, J, k); if (!r) continue; const s = S.at(I, J, k), h = hash(bed.seed, I, J, k, 9) | 0; if (h === id) target = ids.length; ids.push(h); balls.push(s.x - org[0], s.y - org[1], s.z - org[2], r); }
  }
  // A hand's breadth has near a million grains: there the cells are twice as wide.
  const G = field > 60000 ? 2 * GRID : GRID;
  const N = ids.length, lo: V = [1e18, 1e18, 1e18], hi: V = [-1e18, -1e18, -1e18];
  for (let g = 0; g < N; g++) for (let a = 0; a < 3; a++) { lo[a] = min(lo[a]!, balls[4 * g + a]! - balls[4 * g + 3]! * 1.17); hi[a] = max(hi[a]!, balls[4 * g + a]! + balls[4 * g + 3]! * 1.17); }
  const n = [0, 1, 2].map(a => Math.trunc((hi[a]! - lo[a]!) / G) + 1) as V, from = new Uint32Array(n[0] * n[1] * n[2] + 1);
  const each = (f: (cell: number, g: number) => void) => { for (let g = 0; g < N; g++) {
    const c: V = [balls[4 * g]!, balls[4 * g + 1]!, balls[4 * g + 2]!], q = balls[4 * g + 3]! * 1.16, a = [0, 1, 2].map(i => max(0, Math.trunc((c[i]! - q - lo[i]!) / G))), b = [0, 1, 2].map(i => min(n[i]! - 1, Math.trunc((c[i]! + q - lo[i]!) / G)));
    for (let z = a[2]!; z <= b[2]!; z++) for (let y = a[1]!; y <= b[1]!; y++) for (let x = a[0]!; x <= b[0]!; x++) if (len([lo[0] + (x + 0.5) * G - c[0], lo[1] + (y + 0.5) * G - c[1], lo[2] + (z + 0.5) * G - c[2]]) < q + G * 0.87) f((z * n[1] + y) * n[0] + x, g);
  } };
  each(c => { from[c + 1]!++; }); for (let i = 0; i + 1 < from.length; i++) from[i + 1]! += from[i]!;
  const list = new Uint32Array(from[from.length - 1]!), at = from.slice(0, -1); each((c, g) => { list[at[c]!++] = g; });
  return { bed, field, ids: Int32Array.from(ids), balls: Float64Array.from(balls), target, axis, org, lo, cell: G, n, from, list };
}

export function normal(s: Sand, g: Grain, p: V, fp: number): V {
  const e = max(fp * 0.7, g.r * 1e-6), d = (v: V) => solid(g, add(p, v), fp, s.axis) - solid(g, add(p, v, -1), fp, s.axis); return unit([d([e, 0, 0]), d([0, e, 0]), d([0, 0, e])]);
}
function enter(s: Sand, g: Grain, o: V, d: V, a: number, b: number, px: number, spread: number): number {
  let t = a, last = a, fl = 1;
  for (let i = 0; i < 160 && t < b; i++) { const fp = max(px + spread * t, g.r * 1e-7), f = solid(g, add(o, d, t), fp, s.axis); if (f < fp * 0.12) { if (f < 0 && i > 0 && fl > 0) t = last + (t - last) * fl / (fl - f); return t; } last = t; fl = f; t += max(f * 0.72, fp * 0.25); }
  return -1;
}
/** Later bounces of light meet the plain cut form, solved exactly. The normal is blended over the rounded edges. */
export function plain(g: Grain, l: V): V { const e = g.pn.map((n, a) => dot(n, l) - g.pd[a]!), best = max(...e), k = 5 / (g.round + 0.05); let n: V = [0, 0, 0]; g.pn.forEach((p, a) => { n = add(n, p, exp((e[a]! - best) * k)); }); return unit(back(g.R, over(n, g.ax))); }
export function cut(g: Grain, o: V, d: V): [number, number] | null {
  const l = local(g, o), q = scale(over(on(g.R, d), g.ax), 1 / g.r), inn = g.round * 0.16; let a = -1e18, b = 1e18;
  for (let i = 0; i < PLANES; i++) { const k = dot(g.pn[i]!, q), e = g.pd[i]! - inn - dot(g.pn[i]!, l); if (k > 0) b = min(b, e / k); else if (k < 0) a = max(a, e / k); else if (e < 0) return null; if (a > b) return null; }
  return b > 0 ? [a, b] : null;
}
/** `skip` over -2: plain forms only, leaving that grain out. */
export function trace(s: Sand, o: V, d: V, px: number, spread: number, reach = 1e18, skip = -2): { t: number; g: number } | null {
  let t0 = 0, t1 = 1e18; const { lo, n, cell: G } = s;
  for (let a = 0; a < 3; a++) { const l = lo[a]!, u = l + n[a]! * G; if (abs(d[a]!) < 1e-12) { if (o[a]! < l || o[a]! > u) return null; continue; } const x = (l - o[a]!) / d[a]!, y = (u - o[a]!) / d[a]!; t0 = max(t0, min(x, y)); t1 = min(t1, max(x, y)); }
  if (t0 >= t1) return null;
  const p = add(o, d, t0 + 1e-7 * G), c = [0, 0, 0], tm = [0, 0, 0], td = [0, 0, 0], st = [0, 0, 0];
  for (let a = 0; a < 3; a++) { c[a] = min(n[a]! - 1, max(0, floor((p[a]! - lo[a]!) / G))); st[a] = d[a]! > 0 ? 1 : -1; if (abs(d[a]!) < 1e-12) tm[a] = td[a] = 1e18; else { tm[a] = (lo[a]! + (c[a]! + Number(d[a]! > 0)) * G - o[a]!) / d[a]!; td[a] = G / abs(d[a]!); } }
  let best = reach, bg = -1, ns = 0; t1 = min(t1, reach); const seen = [-1, -1, -1, -1, -1, -1, -1, -1];
  for (;;) {
    const at = (c[2]! * n[1] + c[1]!) * n[0] + c[0]!;
    for (let i = s.from[at]!; i < s.from[at + 1]!; i++) {
      const g = s.list[i]!; if (seen.includes(g)) continue; seen[ns++ & 7] = g; if (g === skip) continue;
      const m = ballHit([s.balls[4 * g]!, s.balls[4 * g + 1]!, s.balls[4 * g + 2]!], s.balls[4 * g + 3]!, o, d); if (!m || m[0] > best) continue;
      if (skip > -2) { const x = cut(grain(s, g), o, d); if (x && x[0] > 0 && x[0] < best) { best = x[0]; bg = g; } continue; }
      const t = enter(s, grain(s, g), o, d, m[0], min(m[1], best), px, spread); if (t >= 0 && t < best) { best = t; bg = g; }
    }
    const a = tm[0]! < tm[1]! ? (tm[0]! < tm[2]! ? 0 : 2) : (tm[1]! < tm[2]! ? 1 : 2); if (bg >= 0 && best <= tm[a]!) break;
    c[a]! += st[a]!; if (c[a]! < 0 || c[a]! >= n[a]! || tm[a]! > t1) break; tm[a]! += td[a]!;
  }
  return bg < 0 ? null : { t: best, g: bg };
}

/** Where the eye of an old picture stands and what lights it. `film`: one line of sight at every width and a far eye, as the old film had it. */
export interface Sight { back: V; right: V; up: V; dist: number; px: number; sun: V; sunCos: number; sunCol: V }
export function sight(s: Pick<Sand, 'axis' | 'field'>, W: number, o: { tilt?: number; high?: number; side?: number; film?: boolean } = {}): Sight {
  const F = s.field, wide = smooth(log(2000), log(60000), log(F)), far = o.film ? 0 : wide, N = unit(add(scale(s.axis, 1 - far), [-0.30, -0.52, 0.80], far)), up = unit(add([0, 1, 0], N, -N[1])), tilt = (o.tilt ?? 0) * PI / 180;
  const bk = unit(add(scale(N, cos(tilt)), up, -sin(tilt))), cu = unit(add(up, bk, -dot(up, bk))), sh0 = (o.high ?? 24) * PI / 180, sh = sh0 + (0.20 - sh0) * wide, sa = (o.side ?? 118) * PI / 180, sunCos = cos((F > 30000 ? 6 : 17) * PI / 180);
  return { back: bk, right: cross(cu, bk), up: cu, dist: F * (o.film ? 14 : 2.2), px: F / W, sun: [cos(sh) * cos(sa), cos(sh) * sin(sa), sin(sh)], sunCos, sunCol: scale([1, 0.84, 0.64], 1.15 / (1 - sunCos)) };
}
const sky = (d: V, sun: V): V => { const t = lim(d[2], -0.2, 1), c: V = t < 0 ? [0.22, 0.19, 0.15] : mix3([0.95, 0.92, 0.9], [0.30, 0.48, 0.85], lim(t, 0, 1) ** 0.45); return add(scale(c, 0.55), [1, 0.75, 0.5], 0.9 * max(0, dot(d, sun)) ** 24); };
const fres = (c: number, n: number) => { const s2 = (1 - c * c) / (n * n); if (s2 >= 1) return 1; const ct = sqrt(1 - s2), a = (c - n * ct) / (c + n * ct), b = (n * c - ct) / (n * c + ct); return 0.5 * (a * a + b * b); };
const rough = (n: V, s: number, r: Rng): V => { if (s <= 0) return n; const [t, b] = basis(n), u = r.next(), a = 2 * PI * r.next(), m = s * sqrt(-log(u)); return unit(add(add(n, t, m * cos(a)), b, m * sin(a))); };
const exp3 = (a: V, k: number): V => [exp(a[0] * k), exp(a[1] * k), exp(a[2] * k)];
/** Light along one path. */
export function path(s: Sand, w: Sight, o: V, d: V, px: number, spread: number, r: Rng): V {
  let L: V = [0, 0, 0], T: V = [1, 1, 1], inn = false, g = -2;
  for (let k = 0; k < 40; k++) {
    let p: V, n: V, t: number, gi: number;
    if (inn) {
      const G = grain(s, g), x = cut(G, o, d); t = max(x ? x[1] : 0, 0); gi = g;
      if (G.milk > 0) { const q = -log(r.next()) / G.milk; if (q < t) { T = mul(T, exp3(G.ab, -q)); o = add(o, d, q); { const u = r.next(); d = ball(u, r.next()); } const m = max(...T); if (k > 5) { if (r.next() > m) break; T = scale(T, 1 / m); } continue; } }
      T = mul(T, exp3(G.ab, -t)); p = add(o, d, t); n = scale(plain(G, local(G, p)), -1);
    } else {
      const h = trace(s, o, d, px, spread, 1e18, k ? g : -2); if (!h) { if (dot(d, w.sun) > w.sunCos) L = add(L, mul(T, w.sunCol)); L = add(L, mul(T, sky(d, w.sun))); break; }
      t = h.t; gi = h.g; p = add(o, d, t); const G = grain(s, gi); n = k ? plain(G, local(G, p)) : normal(s, G, p, px + spread * t);
    }
    const G = grain(s, gi); if (dot(n, d) > -1e-3) n = unit(add(n, d, -(dot(n, d) + 0.02))); let m = rough(n, k ? G.rough + 0.05 : G.rough, r); if (dot(m, d) > -1e-3) m = n; const c = -dot(m, d);
    if (G.clear) {
      const F = inn ? fres(c, 1 / G.n) : fres(c, G.n);
      if (r.next() < F) { d = add(d, m, 2 * c); if (dot(d, n) < 0) d = add(d, n, -2 * dot(d, n)); }
      else { const e = inn ? G.n : 1 / G.n, q = max(0, 1 - e * e * (1 - c * c)); d = unit(add(scale(d, e), m, e * c - sqrt(q))); if (dot(d, n) > 0) d = add(d, n, -(2 * dot(d, n) + 0.01)); inn = !inn; }
      T = mul(T, G.stain);
    } else {
      if (r.next() < fres(c, 1.6)) d = add(d, m, 2 * c); else { const [t1, b] = basis(n), u = r.next(), a = 2 * PI * r.next(), q = sqrt(u); d = add(add(scale(t1, q * cos(a)), b, q * sin(a)), n, sqrt(1 - u)); T = mul(T, G.ab); }
      if (dot(d, n) < 0) d = add(d, n, -2 * dot(d, n));
    }
    g = gi; o = p; d = unit(d); if (k > 5) { const q = min(0.97, max(...T)); if (r.next() > q) break; T = scale(T, 1 / q); }
  }
  return [min(L[0], 6), min(L[1], 6), min(L[2], 6)];
}
/** Electrons the detector gets from one place: tilt (a longer way inside the layer they escape from), thin edges, the detector's side, those caught again in hollows. */
export function beam(s: Sand, p: V, n: V, gi: number, view: V, det: V, px: number, seed: number): number {
  const G = grain(s, gi), c = lim(-dot(n, view), 0.08, 1), tilt = min(1 / c, 3.2) - 1, side = 0.5 + 0.5 * dot(n, det), r = new Rng(seed), N = 10, close = px < 0.4; let open = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + r.next()) / N; let d = ball(u, r.next()); if (dot(d, n) < 0) d = scale(d, -1);
    if (close) { const q = px * 40 ** ((i + r.next()) / N) * 1.5, f = solid(G, add(p, d, q), max(px, q * 0.3), s.axis); open += lim(0.5 + 0.75 * f / q, 0, 1); }
    else { const reach = 60 * px, h = trace(s, add(p, n, px * 0.6), d, px * 1.5, 0, reach); open += h ? 0.55 * h.t / reach : 1; }
  }
  return G.se * (0.34 + 0.30 * tilt + 0.34 * side) * ((close ? 0.42 : 0.12) + (close ? 0.58 : 0.88) * (open / N) ** 1.25);
}
/** Height along the summit's axis, nm, for the probe; its middle at `cx`, `cy`, um. `only`: at these pixels. */
export function heights(s: Sand, W: number, H: number, cx = 0, cy = 0, only?: readonly (readonly [number, number])[]): Float64Array<ArrayBuffer> {
  // Fourteen steps from the plane, as the old program took them: where they have not quite arrived the old pictures have it so.
  const w = sight(s, W), g = grain(s, s.target), px = w.px, at = (x: number, y: number) => { const q = add(scale(w.right, cx + (x + 0.5 - W * 0.5) * px), w.up, cy + (H * 0.5 - y - 0.5) * px); let m = 0; for (let i = 0; i < 14; i++) m -= lim(solid(g, add(q, w.back, m), px, s.axis), -0.3 * s.field, 0.3 * s.field); return m * 1e3; };
  if (only) return Float64Array.from(only, ([x, y]) => at(x, y));
  return Float64Array.from({ length: W * H }, (_, i) => at(i % W, Math.floor(i / W)));
}
/** One sample of an old picture, as sand.cpp takes it. */
export function sample(s: Sand, w: Sight, mode: 'light' | 'sem', x: number, y: number, k: number, W: number, H: number, ap = 0): V {
  const r = new Rng(hash(x, y, k, 77) | 0), X = (x + r.next() - W * 0.5) * w.px, Y = (H * 0.5 - y - r.next()) * w.px, foc = add(scale(w.right, X), w.up, Y);
  if (mode === 'light') { const a = 2 * PI * r.next(), q = ap * sqrt(r.next()), o = add(add(scale(w.back, w.dist), w.right, q * cos(a)), w.up, q * sin(a)); return path(s, w, o, unit(add(foc, o, -1)), 0, w.px / w.dist, r); }
  const o = add(foc, w.back, max(3 * s.field, 5000)), d = scale(w.back, -1), h = trace(s, o, d, w.px, 0); if (!h) return [0, 0, 0];
  const p = add(o, d, h.t), v = beam(s, p, normal(s, grain(s, h.g), p, w.px), h.g, d, unit(add(add(scale(w.right, 0.75), w.up, 0.55), w.back, 0.3)), w.px, hash(x, y, k, 5) | 0); return [v, v, v];
}
