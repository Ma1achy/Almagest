/**
 * The inside of a bacterium, as crowded as it is (crowd.cpp and z.h of cloud/inner-zoom, line by line): a drawn view, for no instrument sees it so. nm. Numbers a cubic
 * micrometre from counts of E. coli; sizes from mass; seats by dart-throwing, largest first. The room is 1.5 F by 1.2 F and .55 F deep, its top at z = 0. cell.wgsl walks the
 * rays; `walk`, `side` and `skin` here are its twin, for tests.
 */
import { hash } from './noise';

export type V = [number, number, number];
const { sqrt, sin, cos, abs, max, min, floor, trunc, PI } = Math;
const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => sqrt(dot(a, a)), scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], unit = (a: V): V => scale(a, 1 / len(a));
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const u01 = (h: number) => (h + 0.5) / 4294967296;
const ball = (u: number, v: number): V => { const z = 2 * u - 1, r = sqrt(1 - z * z), a = 2 * PI * v; return [r * cos(a), r * sin(a), z]; };
const basis = (n: V): [V, V] => { const t = unit(abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)); return [t, cross(n, t)]; };
const turn = (s: number): [V, V, V] => { const n = ball(u01(hash(s, 1)), u01(hash(s, 2))), [t, b] = basis(n), a = 2 * PI * u01(hash(s, 3)), c = cos(a), q = sin(a); return [add(scale(t, c), b, q), add(scale(b, c), t, -q), n]; };
/** Value noise, -1..1, quintic. */
export function noise(p: V, s: number): number {
  const i = floor(p[0]), j = floor(p[1]), k = floor(p[2]), q = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), x = q(p[0] - i), y = q(p[1] - j), z = q(p[2] - k), h = (a: number, b: number, c: number) => u01(hash(i + a, j + b, k + c, s)) * 2 - 1, mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), x), mix(h(0, 1, 0), h(1, 1, 0), x), y), mix(mix(h(0, 0, 1), h(1, 0, 1), x), mix(h(0, 1, 1), h(1, 1, 1), x), y), z);
}
const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };

/** 0 ribosome, 1 folding barrel, 2 big enzyme, 3 the many, 4 transfer RNA, 5 small proteins. */
interface Mol { c: V; R: [V, V, V]; r: number; kind: number; id: number; q: V[]; s: number[]; col: V; bump: number }
interface Seg { a: V; b: V; r: number; s0: number; k: number }
const LOOKS: readonly V[] = [[0.47, 0.55, 0.60], [0.60, 0.58, 0.48], [0.46, 0.55, 0.47], [0.58, 0.49, 0.54]];
function make(kind: number, id: number): Mol {
  const m: Mol = { c: [0, 0, 0], R: turn(id), r: 0, kind, id, q: [], s: [], col: [0, 0, 0], bump: 0.32 }, ad = (x: number, y: number, z: number, s: number) => { m.q.push([x, y, z]); m.s.push(s); }, u = (i: number) => u01(hash(id, 40 + i));
  if (kind === 0) { for (const b of [[0, 0, 3.6, 8.2], [5.5, 1, 3, 6.2], [-5.5, 0, 3.4, 6], [0, 5, 4.2, 5.8], [9.6, 2, 7, 2.3], [-9.4, 2, 6.2, 2.6], [0, 1, 11, 2.6], [0, -1, -6.2, 5.4], [5.2, 0, -6.8, 4.2], [-5.8, 1, -7.2, 4.4], [-9, 0, -4.4, 2.7]] as const) ad(b[0], b[1], b[2], b[3]); m.r = 14.5; const t = u01(hash(id, 1)); m.col = [0.58 + 0.08 * t, 0.50 + 0.07 * t, 0.42 + 0.04 * t]; m.bump = 0.5; }
  if (kind === 1) { for (let i = 0; i < 14; i++) { const a = (i % 7) * 2 * PI / 7 + (i > 6 ? 0.45 : 0); ad(4.6 * cos(a), 4.6 * sin(a), i < 7 ? 3.7 : -3.7, 2.55); } m.r = 8.6; m.col = [0.40, 0.52, 0.56]; }
  if (kind === 2) { for (const b of [[0, 0, 0, 3.6], [4.2, 1, 0, 3.2], [-3.8, 2, 1, 3], [2.2, -4, 0, 2.6], [-1.6, -3.8, -1, 2.7], [0, 1, 4, 2.4]] as const) ad(b[0], b[1], b[2], b[3]); m.r = 8.2; m.col = [0.62, 0.42, 0.36]; }
  if (kind === 3) { const s = 1.55 + 0.75 * u(0), k = 2 + trunc(u(1) * 4); for (let i = 0; i < k; i++) { const d = scale(ball(u(2 + 2 * i), u(3 + 2 * i)), s * (k > 2 ? 1.05 : 0.8)); ad(...d, s * (0.78 + 0.34 * u(12 + i))); } m.r = s * 2.5; m.col = LOOKS[trunc(u(20) * 4)]!; }
  if (kind === 4) { for (const b of [[0, 0, 0, 1.05], [0, 0, 1.9, 1], [0, 0, 3.7, 0.95], [1.8, 0, -0.6, 1], [3.4, 0, -1.1, 0.9]] as const) ad(b[0], b[1], b[2], b[3]); m.r = 4.9; m.col = [0.74, 0.60, 0.38]; m.bump = 0.2; }
  if (kind === 5) { ad(0, 0, 0, 0.75 + 0.35 * u(0)); m.r = 1.6; m.col = [0.60, 0.60, 0.57]; m.bump = 0.15; }
  return m;
}
/** Colours of the strands: DNA, and a messenger. */
const STRAND: readonly V[] = [[0.36, 0.47, 0.62], [0.74, 0.60, 0.38]];
/** Kind, and how many a cubic micrometre. */
const WANT = [[0, 27000], [1, 3500], [2, 26000], [3, 2300000], [4, 330000], [5, 2600000]] as const;
const GRID = 7;
export interface Room { F: number; mols: Mol[]; segs: Seg[]; lo: V; n: [number, number, number]; cells: number[][] }
/** Everybody in the room, seated. */
export function room(F: number, seed: number): Room {
  const X = F * 0.75, Y = F * 0.60, Z = F * 0.55, mols: Mol[] = [], segs: Seg[] = [], cs = 15, kx = trunc(2 * X / cs + 2), ky = trunc(2 * Y / cs + 2), kz = trunc(Z / cs + 2), K: number[][] = Array.from({ length: kx * ky * kz }, () => []);
  let p: V = [-X - 5, -0.10 * F, -16], d = unit([1, 0.22, -0.05]);
  for (let i = 0, s = 0; i < 400 && p[0] < X + 5; i++, s += 3) { d = unit(add(add(d, ball(u01(hash(seed, i, 71)), u01(hash(seed, i, 72))), 0.10), [0.02, 0, -0.02 * (p[2] + 16) / 10])); const q = add(p, d, 3); segs.push({ a: p, b: q, r: 1.05, s0: s, k: 0 }); p = q; }
  p = [X * 0.1, Y + 3, -10]; d = unit([-0.4, -1, 0]);
  for (let i = 0; i < 90; i++) { d = unit(add(d, ball(u01(hash(seed, i, 81)), u01(hash(seed, i, 82))), 0.5)); const q = add(p, d, 1.8); segs.push({ a: p, b: q, r: 0.62, s0: 0, k: 1 }); p = q; }
  const seat = (m: Mol) => m.kind === 0 ? 11.6 : m.kind === 4 ? 2.4 : m.r * (m.kind === 5 ? 0.7 : 0.80), free = (q: V, r: number) => {
    const i = trunc((q[0] + X) / cs), j = trunc((q[1] + Y) / cs), k = trunc(-q[2] / cs);
    for (let a = max(i - 2, 0); a <= min(i + 2, kx - 1); a++) for (let b = max(j - 2, 0); b <= min(j + 2, ky - 1); b++) for (let e = max(k - 2, 0); e <= min(k + 2, kz - 1); e++) for (const o of K[(e * ky + b) * kx + a]!) { const m = mols[o]!, dx = m.c[0] - q[0], dy = m.c[1] - q[1], dz = m.c[2] - q[2]; if (sqrt(dx * dx + dy * dy + dz * dz) < seat(m) + r) return null; }
    for (const g of segs) if (len([(g.a[0] + g.b[0]) * 0.5 - q[0], (g.a[1] + g.b[1]) * 0.5 - q[1], (g.a[2] + g.b[2]) * 0.5 - q[2]]) < r + 1.6) return null;
    return (k * ky + j) * kx + i;
  };
  let id = 0;
  for (const [kind, per] of WANT) for (let i = 0, n = trunc(per * (4 * X * Y * Z * 1e-9)); i < n; i++) {
    id++;
    const m = make(kind, hash(seed, kind, i) | 0), r = seat(m);
    for (let t = 0; t < 40; t++) {
      const q: V = [(2 * u01(hash(seed, id, t, 1)) - 1) * X, (2 * u01(hash(seed, id, t, 2)) - 1) * Y, -u01(hash(seed, id, t, 3)) * Z], at = free(q, r);
      if (at === null) continue;
      m.c = q; K[at]!.push(mols.length); mols.push(m); break;
    }
  }
  const lo: V = [-X - 16, -Y - 16, -Z - 16], n: [number, number, number] = [trunc((2 * X + 32) / GRID + 1), trunc((2 * Y + 32) / GRID + 1), trunc((Z + 34) / GRID + 1)], cells: number[][] = Array.from({ length: n[0] * n[1] * n[2] }, () => []);
  const lay = (i: number, C: V, R: number) => {
    const a = C.map((c, k) => max(0, trunc((c - R - lo[k]!) / GRID))), b = C.map((c, k) => min(n[k]! - 1, trunc((c + R - lo[k]!) / GRID)));
    for (let z = a[2]!; z <= b[2]!; z++) for (let y = a[1]!; y <= b[1]!; y++) for (let x = a[0]!; x <= b[0]!; x++) if (len([lo[0] + (x + 0.5) * GRID - C[0], lo[1] + (y + 0.5) * GRID - C[1], lo[2] + (z + 0.5) * GRID - C[2]]) < R + GRID * 0.87) cells[(z * n[1] + y) * n[0] + x]!.push(i);
  };
  mols.forEach((m, i) => lay(i, m.c, m.r));
  segs.forEach((g, i) => lay(mols.length + i, scale(add(g.a, g.b), 0.5), len(add(g.b, g.a, -1)) * 0.5 + g.r + 0.5));
  return { F, mols, segs, lo, n, cells };
}

function body(m: Mol, p: V): number {
  const e = add(p, m.c, -1), q: V = [dot(m.R[0], e), dot(m.R[1], e), dot(m.R[2], e)]; let d = 1e9;
  m.q.forEach((b, i) => { d = smin(d, len(add(q, b, -1)) - m.s[i]!, m.kind === 0 ? 1.6 : 0.9); });
  if (d < 2) d -= m.bump * (noise(scale(q, 1 / (m.kind === 0 ? 1.7 : 1.05)), m.id) + 0.55 * noise(scale(q, 1 / 0.55), m.id + 1 | 0));
  return d * (d < 2 ? 0.42 : 0.62);
}
const ACROSS = unit([0.31, 0.52, 0.8]), [A0] = basis(ACROSS);
function strand(g: Seg, p: V): number {
  const d = add(g.b, g.a, -1), t = min(max(dot(add(p, g.a, -1), d) / dot(d, d), 0), 1), e = add(add(p, g.a, -1), d, -t), r = len(e);
  if (r > g.r + 2) return r - g.r - 0.6;
  const L = len(d), u = scale(d, 1 / L), a = unit(add(A0, u, -dot(A0, u))), b = cross(u, a);
  if (g.k !== 0) return (r - g.r - 0.22 * noise(scale(p, 1 / 0.7), 5)) * 0.7;
  const f = Math.atan2(dot(e, b), dot(e, a)) - (g.s0 + t * L) * 2 * PI / 3.4;
  return (r - g.r + 0.42 * (1 - max(cos(f), cos(f + 2.3))) - 0.10 * noise(scale(p, 1 / 0.4), 3)) * 0.6;
}
const far = (R: Room, i: number, p: V) => i < R.mols.length ? body(R.mols[i]!, p) : strand(R.segs[i - R.mols.length]!, p);
/** Where a ray meets somebody, and whom. */
export function walk(R: Room, o: V, d: V, fp: number, tmax = 1e9): { t: number; who: number } | null {
  let t0 = 0, t1 = tmax;
  for (let a = 0; a < 3; a++) { let x = (R.lo[a]! - o[a]!) / d[a]!, y = (R.lo[a]! + R.n[a]! * GRID - o[a]!) / d[a]!; if (x > y) [x, y] = [y, x]; t0 = max(t0, x); t1 = min(t1, y); }
  if (t0 >= t1) return null;
  const c = [0, 1, 2].map(a => min(R.n[a]! - 1, max(0, floor((o[a]! + d[a]! * (t0 + 1e-6) - R.lo[a]!) / GRID)))), tm = [0, 1, 2].map(a => (R.lo[a]! + (c[a]! + (d[a]! > 0 ? 1 : 0)) * GRID - o[a]!) / d[a]!);
  let best = tmax, who = -1;
  for (;;) {
    for (const i of R.cells[(c[2]! * R.n[1] + c[1]!) * R.n[0] + c[0]!]!) {
      let C: V, r: number; if (i < R.mols.length) { C = R.mols[i]!.c; r = R.mols[i]!.r; } else { const g = R.segs[i - R.mols.length]!; C = scale(add(g.a, g.b), 0.5); r = len(add(g.b, g.a, -1)) * 0.5 + g.r + 0.5; }
      const e = add(o, C, -1), B = dot(e, d), q2 = B * B - dot(e, e) + r * r;
      if (q2 < 0) continue;
      const q = sqrt(q2), te = min(-B + q, best);
      for (let k = 0, t = max(-B - q, 0); k < 90 && t < te; k++) { const f = far(R, i, add(o, d, t)); if (f < fp * 0.3) { best = t; who = i; break; } t += max(f, fp * 0.3); }
    }
    const a = tm[0]! < tm[1]! ? tm[0]! < tm[2]! ? 0 : 2 : tm[1]! < tm[2]! ? 1 : 2;
    if (who >= 0 && best <= tm[a]!) break;
    c[a]! += d[a]! > 0 ? 1 : -1;
    if (c[a]! < 0 || c[a]! >= R.n[a]! || tm[a]! > t1) break;
    tm[a]! += GRID / abs(d[a]!);
  }
  return who < 0 ? null : { t: best, who };
}
export function side(R: Room, i: number, p: V, e: number): V { const f = (x: number, y: number, z: number) => far(R, i, [p[0] + x, p[1] + y, p[2] + z]); return unit([f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)]); }
/** Colour of somebody's outside; colours are signs. */
export function skin(R: Room, i: number, p: V): V {
  if (i >= R.mols.length) return STRAND[R.segs[i - R.mols.length]!.k]!;
  const m = R.mols[i]!, e = add(p, m.c, -1), q: V = [dot(m.R[0], e), dot(m.R[1], e), dot(m.R[2], e)], c = scale(m.col, 1 + 0.16 * noise(scale(q, 1 / 1.3), m.id + 7 | 0));
  return m.kind === 0 && q[2] < -1.6 ? [c[0] * 0.88, c[1] * 0.93, c[2]] : c;
}

/** Eye, what it looks at and the sun of the old picture, nm; its width of view F there. */
export const OLD = { F: 130, eye: [0, -0.55 * 130, 1.9 * 130] as V, to: [0, 0, -8] as V, sun: unit([-0.62, 0.55, 0.52]) };
/**
 * The room for cell.wgsl. `people`: five rows each: middle, radius; first axis, first ball; second axis, how many balls; colour, relief; kind and number as whole numbers.
 * A strand's piece: from, radius; to, way along; colour, -1; kind 6 or 7. `balls`: place and radius. `grid`: for each cell and one more where its list begins, then the lists.
 */
export function seats(F: number, seed: number): { people: Float32Array<ArrayBuffer>; balls: Float32Array<ArrayBuffer>; grid: Uint32Array<ArrayBuffer>; shape: Float32Array<ArrayBuffer> } {
  const R = room(F, seed), n = R.mols.length + R.segs.length, people = new Float32Array(20 * n), whole = new Int32Array(people.buffer), balls: number[] = [], heads = new Uint32Array(R.cells.length + 1), lists: number[] = [];
  R.mols.forEach((m, i) => { const at = balls.length / 4; m.q.forEach((q, k) => balls.push(...q, m.s[k]!)); people.set([...m.c, m.r, ...m.R[0], at, ...m.R[1], m.q.length, ...m.col, m.bump], 20 * i); whole.set([m.kind, m.id], 20 * i + 16); });
  R.segs.forEach((g, k) => { const i = R.mols.length + k; people.set([...scale(add(g.a, g.b), 0.5), len(add(g.b, g.a, -1)) * 0.5 + g.r + 0.5, ...g.a, g.r, ...g.b, g.s0, ...STRAND[g.k]!, 0], 20 * i); whole.set([6 + g.k, 0], 20 * i + 16); });
  R.cells.forEach((c, i) => { heads[i] = R.cells.length + 1 + lists.length; lists.push(...c); heads[i + 1] = R.cells.length + 1 + lists.length; });
  return { people, balls: Float32Array.from(balls), grid: Uint32Array.from([...heads, ...lists]), shape: Float32Array.from([...R.lo, GRID, ...R.n, n]) };
}
