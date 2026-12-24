// From living-ground/leaf.ts (cloud/living-places adea8756b), without cones, flowers and fruit: those come with the first record that bears them (bloom.ts there).
// One leaf as a real shape, and one shoot: a stem with its leaves, needles, cones or blossom. A tree uses a handful of shoots many times.
import { type V3, type Affine, Mesh, Rand, GOLD, TAU, along, at, basis, cross, dot, mad, scale, sub, tube, unit, mix, sat } from './kit';

export type Outline = 'ovate' | 'lance' | 'obovate' | 'lobed' | 'round' | 'triangle' | 'linear' | 'needle' | 'fan' | 'scale' | 'feather' | 'petal' | 'heart' | 'spoon' | 'pinna';
export interface LeafSpec {
  shape: Outline; /** Length and width of the blade, m. */ L: number; W: number; /** Stalk, share of the length. */ stalk?: number; /** Lobes a side, or teeth. */ lobes?: number; deep?: number;
  /** How far the halves are raised, rad; how far the blade bends down along its length, rad; ripple of the edge. */ fold?: number; curl?: number; wave?: number; /** Leaflets a side of a feather leaf; second order if `twice`. */ pairs?: number; twice?: boolean;
}
/** Half width at v along the blade, 1 at its widest. */
export function half(s: LeafSpec, v: number): number {
  const b = (p: number, q: number) => { const m = p / (p + q); return v ** p * (1 - v) ** q / (m ** p * (1 - m) ** q); }, n = s.lobes ?? 0, d = s.deep ?? 0;
  switch (s.shape) {
    case 'ovate': return b(0.55, 0.95) * (n ? 1 - d * (v * n * 2 % 1) : 1); case 'lance': return b(0.6, 1.1); case 'obovate': return b(1.1, 0.42); case 'round': return Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)); case 'triangle': return (v < 0.22 ? Math.sqrt(v / 0.22) : ((1 - v) / 0.78) ** 0.95) * (n ? 1 - d * (v * n * 2 % 1) : 1);
    case 'lobed': { const e = b(0.95, 0.42), w = v * n - 0.25, f = 0.5 + 0.5 * Math.cos(TAU * w); return e * (1 - d * (v > 0.93 ? 0.3 : 1) * (1 - f ** 0.45)); } case 'linear': return Math.min(1, v * 8 + 0.4) * (1 - v ** 3); case 'petal': return b(1.0, 0.3); case 'heart': return b(0.30, 0.95) * (n ? 1 - d * (v * n * 2 % 1) : 1); case 'pinna': { const f = Math.abs(Math.cos(Math.PI * v * n)); return Math.min(1, 0.55 + v * 8) * (1 - v) ** 0.7 * (1 - d * (1 - f ** 0.6)); } case 'spoon': return b(1.6, 0.35); default: return b(0.5, 0.5);
  }
}
/** Rows of the blade at a level: 0 whole, 1 four triangles, 2 two triangles. */
const ROWS = (s: LeafSpec, level: number) => level ? (level === 1 ? 2 : 1) : s.shape === 'lobed' ? 7 * (s.lobes ?? 4) : s.lobes ? 2 * s.lobes : s.shape === 'linear' ? 6 : 6;
/** Mean of `half` over the length, by which a simple blade must be narrowed to keep the area. */
export function fill(s: LeafSpec): number { const n = ROWS(s, 0), h = (i: number) => half(s, Math.min(Math.max(i / n, 1e-4), 1 - 1e-4)); let a = 0; for (let i = 0; i < n; i++) a += (h(i) + h(i + 1)) / 2 / n; return a; }
/** Puts one leaf at m: z along the leaf, x its upper face. k scales it. */
export function leaf(M: Mesh, s: LeafSpec, m: Affine, mat: number, k = 1, col: V3 = [1, 1, 1], level = 0, wood = mat, open = 1): void {
  const L = s.L * k, W = s.W * k / 2;
  if (s.shape === 'needle') { const y: V3 = [m[1]!, m[5]!, m[9]!], x: V3 = [m[0]!, m[4]!, m[8]!], c = (s.curl ?? 0) * L * 0.35, a = at(m, [0, -W, 0]), b = at(m, [0, W, 0]), t = at(m, [-c, 0, L]), n1 = unit(mad(x, y, -0.7)), n2 = unit(mad(x, y, 0.7)); if (level || !s.curl) { const h = at(m, [0, W * 0.8, L * 0.55]), g = at(m, [0, -W * 0.8, L * 0.55]), i = [M.vert(a, n1, -1, 0, col, open), M.vert(b, n2, 1, 0, col, open), M.vert(h, n2, 1, 0.5, col, open), M.vert(g, n1, -1, 0.5, col, open), M.vert(t, x, 0, 1, col, open)]; M.tri(i[0]!, i[1]!, i[2]!, mat); M.tri(i[0]!, i[2]!, i[3]!, mat); M.tri(i[3]!, i[2]!, i[4]!, mat); } else { const mid = (v: number, w: number) => at(m, [-c * v * v, w, L * v]); let p0 = M.vert(a, n1, -1, 0, col, open), p1 = M.vert(b, n2, 1, 0, col, open); for (let i = 1; i <= 4; i++) { const v = i / 4, w = W * (1 - v ** 4), q0 = M.vert(mid(v, -w), n1, -1, v, col, open), q1 = M.vert(mid(v, w), n2, 1, v, col, open); M.tri(p0, p1, q1, mat); M.tri(p0, q1, q0, mat); p0 = q0; p1 = q1; } } return; }
  if (s.shape === 'feather') { feather(M, s, m, mat, k, col, level, wood, open); return; }
  if (s.shape === 'fan') { fan(M, s, m, mat, k, col, level, open); return; }
  const st = (s.stalk ?? 0) * L, n = ROWS(s, level), F = s.fold ?? 0.25, C = s.curl ?? 0.4, wv = s.wave ?? 0, nar = level ? fill(s) / (level === 1 ? 0.5 : 0.5) : 1; let pl = -1, pm = -1, pr = -1;
  if (st && level === 0) { const r = Math.max(0.0006, L * 0.008), a = at(m, [r, 0, 0]), b = at(m, [r, 0, st]), y: V3 = scale([m[1]!, m[5]!, m[9]!], r * 1.6), x: V3 = [m[0]!, m[4]!, m[8]!], i = [M.vert(sub(a, y), x, 0, 0, col, open), M.vert(mad(a, y, 1), x, 0, 0, col, open), M.vert(mad(b, y, 1), x, 0, 0, col, open), M.vert(sub(b, y), x, 0, 0, col, open)]; M.tri(i[0]!, i[1]!, i[2]!, wood); M.tri(i[0]!, i[2]!, i[3]!, wood); }
  if (level === 2) { const w = W * nar, x: V3 = unit([m[0]!, m[4]!, m[8]!]), b = C * 0.5, k = [M.vert(at(m, [0, 0, st]), x, 0, 0, col, open), M.vert(at(m, [-L * b * 0.25, -w, st + L * 0.5]), x, -1, 0.5, col, open), M.vert(at(m, [-L * b, 0, st + L * Math.cos(b * 0.6)]), x, 0, 1, col, open), M.vert(at(m, [-L * b * 0.25, w, st + L * 0.5]), x, 1, 0.5, col, open)]; M.tri(k[0]!, k[1]!, k[2]!, mat); M.tri(k[0]!, k[2]!, k[3]!, mat); return; }
  for (let i = 0; i <= n; i++) {
    const v = i / n, a = C * v, z = st + (C > 1e-3 ? L * Math.sin(a) / C : L * v), x = C > 1e-3 ? -L * (1 - Math.cos(a)) / C : 0, w = level ? (level === 1 ? (i === 1 ? W * nar : 0) : W * nar * 0.5) : W * half(s, Math.min(Math.max(v, 1e-4), 1 - 1e-4)), rip = wv * W * Math.sin(v * 17 + 1), up = w * Math.sin(F), sd = w * Math.cos(F), nx = Math.cos(a), nz = Math.sin(a);
    const P = (yy: number, h: number): V3 => at(m, [x + h * nx, yy, z + h * nz]), N = (q: number): V3 => { const f = q * F; return unit([m[0]! * nx * Math.cos(f) + m[1]! * -Math.sin(f) + m[2]! * nz * Math.cos(f), m[4]! * nx * Math.cos(f) + m[5]! * -Math.sin(f) + m[6]! * nz * Math.cos(f), m[8]! * nx * Math.cos(f) + m[9]! * -Math.sin(f) + m[10]! * nz * Math.cos(f)]); };
    const l = M.vert(P(-sd, up + rip), N(-1), -1, v, col, open), c = M.vert(P(0, 0), N(0), 0, v, col, open), r = M.vert(P(sd, up - rip), N(1), 1, v, col, open); if (i) { if (i > 1 || w >= 0) { M.tri(pl, pm, c, mat); M.tri(pl, c, l, mat); M.tri(pm, pr, r, mat); M.tri(pm, r, c, mat); } } pl = l; pm = c; pr = r;
  }
}
/** Leaflets on both sides of a stalk (ash, palm, acacia, fern). */
function feather(M: Mesh, s: LeafSpec, m: Affine, mat: number, k: number, col: V3, level: number, wood: number, open: number): void {
  const L = s.L * k, W = s.W * k / 2, n = Math.max(2, level ? Math.ceil((s.pairs ?? 8) / (level === 1 ? 2 : 5)) : s.pairs ?? 8), C = s.curl ?? 0.6, wide = (s.pairs ?? 8) / n, st = (s.stalk ?? 0.12), P = (v: number): V3 => { const a = C * v; return [C > 1e-3 ? -L * (1 - Math.cos(a)) / C : 0, 0, C > 1e-3 ? L * Math.sin(a) / C : L * v]; }, pts: V3[] = [], rad: number[] = [], q = level ? 3 : 7;
  for (let i = 0; i <= q; i++) { pts.push(at(m, P(i / q))); rad.push(L * 0.0065 * (1 - 0.85 * i / q)); } tube(M, pts, rad, 3, wood, { col, open });
  for (let i = 0; i <= n; i++) for (const sd of i === n ? [0] : [-1, 1]) { const v = st + (1 - st) * (i + 0.5 + 0.12 * sd) / (n + 0.5), a = C * v, e = Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * (v - st) / (1 - st)) ** 0.7) ** 0.7, l = Math.max(0.12, e) * W, t: V3 = [-Math.sin(a), 0, Math.cos(a)], nn: V3 = [Math.cos(a), 0, Math.sin(a)], y: V3 = [0, 1, 0], fw = 0.35 + 0.5 * v, d = sd ? unit(mad(mad(scale(y, sd * Math.cos(fw)), t, Math.sin(fw)), nn, 0.16)) : t, o = at(m, P(Math.min(v, 1))), D: V3 = [m[0]! * d[0] + m[1]! * d[1] + m[2]! * d[2], m[4]! * d[0] + m[5]! * d[1] + m[6]! * d[2], m[8]! * d[0] + m[9]! * d[1] + m[10]! * d[2]], U: V3 = [m[0]! * nn[0] + m[2]! * nn[2], m[4]! * nn[0] + m[6]! * nn[2], m[8]! * nn[0] + m[10]! * nn[2]];
    const fr = along(D, U, o); if (s.twice && level < 2) leaf(M, { shape: 'pinna', L: l, W: Math.min(l * 0.17, 0.62 * L * (1 - st) / n), lobes: level ? 0 : Math.max(5, Math.min(13, Math.round(l / 0.009))), deep: 0.55, curl: 0.35, fold: 0.12 }, fr, mat, 1, col, level && level + 1, wood, open); else { const one: LeafSpec = { shape: 'lance', L: l, W: l * (s.deep ?? 0.24) * (level ? wide : 1), fold: 0.12, curl: 0.45 }; blade(M, one, fr, mat, col, level ? 1 : 3, open); } }
}
/** Narrow blade of a few rows, one face wide. */
export function blade(M: Mesh, s: LeafSpec, m: Affine, mat: number, col: V3, n: number, open = 1): void { const C = s.curl ?? 0; let a = -1, b = -1; for (let i = 0; i <= n; i++) { const v = i / n, q = C * v, z = C > 1e-3 ? s.L * Math.sin(q) / C : s.L * v, x = C > 1e-3 ? -s.L * (1 - Math.cos(q)) / C : 0, w = s.W / 2 * (n === 1 ? (i ? 0.25 : 1) : Math.max(half(s, Math.min(Math.max(v, 0.06), 0.999)), i === 0 ? 0.35 : 0)), N: V3 = [Math.cos(q), 0, Math.sin(q)], nn: V3 = unit([m[0]! * N[0] + m[2]! * N[2], m[4]! * N[0] + m[6]! * N[2], m[8]! * N[0] + m[10]! * N[2]]), c = M.vert(at(m, [x, -w, z]), nn, -1, v, col, open), d = M.vert(at(m, [x, w, z]), nn, 1, v, col, open); if (i) { M.tri(a, b, d, mat); M.tri(a, d, c, mat); } a = c; b = d; } }
/** Lobes spread like a hand (maple): one ring of points round the stalk's end. */
function fan(M: Mesh, s: LeafSpec, m: Affine, mat: number, k: number, col: V3, level: number, open: number): void {
  const L = s.L * k / 1.6, n = s.lobes ?? 5, d = s.deep ?? 0.5, q = level ? 6 : n * 8, st = (s.stalk ?? 0.5) * L, C = s.curl ?? 0.4, c0 = M.vert(at(m, [0, 0, st]), unit([m[0]!, m[4]!, m[8]!]), 0, 0, col, open), ring: number[] = [];
  for (let i = 0; i <= q; i++) { const a = -2.55 + 5.1 * i / q, f = level ? 0.80 : 1 - d * Math.min(1, 1.3 * Math.abs(((a / 5.1 * n + 50.5) % 1) * 2 - 1)) ** 0.8 * (1 + (i % 2 ? 0.14 : 0)), r = L * f * (0.55 + 0.45 * Math.cos(a / 2) ** 1.2) * (level ? 0.9 : 1), y = r * Math.sin(a) * s.W / s.L, z = st + r * Math.cos(a), b = (r / L) ** 2; ring.push(M.vert(at(m, [-C * 0.35 * L * b + 0.12 * L * Math.abs(Math.sin(a)) * (s.fold ?? 0.3), y, z]), unit([m[0]! + 0.5 * C * b * m[2]!, m[4]! + 0.5 * C * b * m[6]!, m[8]! + 0.5 * C * b * m[10]!]), y / L, (z - st) / L, col, open)); }
  for (let i = 0; i < q; i++) M.tri(c0, ring[i]!, ring[i + 1]!, mat);
}

export interface ShootSpec {
  /** Length of the main stem, m; its thickness at the base, m. */ len: number; r: number; /** Side stems, their angle and share of length. */ side: number; angle: number; part: number;
  /** spiral, flat (two rows), pairs (crossed), tuft (all at the tips). */ set: 'spiral' | 'flat' | 'pairs' | 'tuft'; /** Space between leaves along the stem, m; bare share at the base; leaves stand off by this angle, rad. */ gap: number; bare?: number; lean: number;
  /** Fall along the stem, rad; crookedness. */ sag?: number; crook?: number; /** 0 leaves face anywhere .. 1 all face up. */ level?: number; /** Leaves hang by gravity, 0..1. */ hang?: number; /** Size spread. */ vary?: number; /** Tips shrink. */ taper?: number;
}
export interface LeafAt { m: Affine; k: number; col: V3; rank: number }
export interface Shoot { stems: { p: V3[]; r: number[] }[]; leaves: LeafAt[]; ends: { p: V3; d: V3 }[]; spec: ShootSpec; leaf: LeafSpec }
/** One shoot growing along +z from the origin; +x is up toward the light. */
export function shoot(S: ShootSpec, l: LeafSpec, seed: number): Shoot {
  const R = new Rand(seed), out: Shoot = { stems: [], leaves: [], ends: [], spec: S, leaf: l }, up: V3 = unit([1, 0, 0.25]);
  const stem = (o: V3, d: V3, len: number, r: number, depth: number) => {
    const n = Math.max(3, Math.round(len / 0.05)), p: V3[] = [o], rr = [r]; let q = o, dir = d; for (let i = 0; i < n; i++) { dir = unit([dir[0] + (S.crook ?? 0.12) * (R.u() - 0.5) * 2 - (S.sag ?? 0) / n, dir[1] + (S.crook ?? 0.12) * (R.u() - 0.5) * 2, dir[2] + (S.crook ?? 0.12) * (R.u() - 0.5)]); q = mad(q, dir, len / n); p.push(q); rr.push(r * (1 - 0.7 * (i + 1) / n)); } out.stems.push({ p, r: rr }); out.ends.push({ p: q, d: dir });
    const pos = (t: number): { p: V3; d: V3 } => { const x = Math.min(t * n, n - 1e-6), i = Math.floor(x); return { p: mad(p[i]!, sub(p[i + 1]!, p[i]!), x - i), d: unit(sub(p[i + 1]!, p[i]!)) }; };
    const k = Math.max(1, Math.round(len * (1 - (depth ? 0.1 : S.bare ?? 0.15)) / S.gap)), t0 = depth ? 0.1 : S.bare ?? 0.15; let ph = R.u() * TAU;
    for (let i = 0; i < k; i++) { const f = S.set === 'tuft' ? 1 - (1 - i / k) * 0.35 : (i + 0.5 * R.u() + 0.3) / k, c = pos(t0 + (1 - t0) * Math.min(f, 0.999)), size = (1 + (S.vary ?? 0.25) * (R.u() - 0.5) * 2) * (1 - (S.taper ?? 0.3) * f ** 3);
      const one = (a: number) => { let x: V3; if (S.set === 'flat') x = scale(unit(cross(c.d, up)), a); else { const [b1, b2] = basis(c.d); x = mad(scale(b1, Math.cos(a)), b2, Math.sin(a)); } const lean = S.lean * (S.set === 'tuft' ? 1.15 - 0.75 * f : 1) + 0.25 * (R.u() - 0.5); let dl = unit(mad(scale(c.d, Math.cos(lean)), x, Math.sin(lean))); if (S.hang) dl = unit(mad(dl, up, -S.hang * (0.6 + R.u()))); let nn: V3 = unit(mad(c.d, dl, -dot(c.d, dl))); const lv = (S.level ?? 0.6), j: V3 = [R.u() - 0.5, R.u() - 0.5, R.u() - 0.5]; nn = unit([mix(nn[0], up[0], lv) + 0.7 * j[0], mix(nn[1], up[1], lv) + 0.7 * j[1], mix(nn[2], up[2], lv) + 0.7 * j[2]]); const t = 0.86 + 0.28 * R.u(), y = R.u(); out.leaves.push({ m: along(dl, nn, c.p), k: size, col: [t * (0.93 + 0.2 * y), t, t * (1.1 - 0.25 * y)], rank: R.u() }); };
      if (S.set === 'pairs') { one(ph); one(ph + Math.PI); ph += Math.PI / 2; } else if (S.set === 'flat') one(i % 2 ? 1 : -1); else { one(ph); ph += GOLD; } }
    if (depth < 1) for (let i = 0; i < S.side; i++) { const t = t0 + (0.92 - t0) * (i + R.u() * 0.6) / S.side, c = pos(t), a = S.set === 'flat' ? (i % 2 ? 0.5 : -0.5) * Math.PI : ph + i * GOLD, w = unit(cross(c.d, up)), h = cross(w, c.d), x: V3 = S.set === 'flat' ? scale(w, i % 2 ? 1 : -1) : mad(scale(w, Math.cos(a)), h, Math.sin(a)), an = S.angle * (0.8 + 0.4 * R.u()); stem(c.p, unit(mad(scale(c.d, Math.cos(an)), x, Math.sin(an))), len * S.part * (1.05 - 0.6 * t) * (0.8 + 0.4 * R.u()), r * 0.55, depth + 1); }
  };
  stem([0, 0, 0], [0, 0, 1], S.len, S.r, 0); return out;
}
/** The shoot as triangles. Levels: 0 every leaf whole; 1 every leaf, few triangles; 2 a quarter of the leaves, four times the area (needles: a fourteenth); 3 a fourteenth (needles: a seventieth). Area is kept; at level 3 a fifth is taken off, since few large leaves hide each other less than many small ones (measured: measure.py).
 *  `bare`: share of leaves already fallen. `inner`: how open the shoot's leaves are to the sky at its base. */
export function drawShoot(s: Shoot, mat: { leaf: number; wood: number }, level: number, bare = 0, M = new Mesh()): Mesh {
  const keep = (s.leaf.shape === 'needle' ? [1, 1, 0.07, 0.014] : [1, 1, 0.25, 0.07])[level]!, L = s.spec.len, full = s.leaves.filter(l => l.rank * 0.999 >= bare), want = Math.max(Math.min(3, full.length), Math.round(full.length * keep)), left = keep === 1 ? full : Array.from({ length: want }, (_, i) => full[Math.floor((i + 0.5) / want * full.length)]!), sq = (a: LeafAt[]) => a.reduce((q, l) => q + l.k * l.k, 0), few = level === 3 && s.leaf.shape !== 'needle' ? 0.89 : 1, grow = few * Math.sqrt(sq(s.leaves) * (1 - bare) / Math.max(1e-6, sq(left)));
  s.stems.forEach((t, i) => { if (level === 3 || (level === 2 && i > 1)) return; tube(M, level ? [t.p[0]!, t.p[t.p.length >> 1]!, t.p[t.p.length - 1]!] : t.p, level ? [t.r[0]!, t.r[t.r.length >> 1]!, t.r[t.r.length - 1]!] : t.r, level ? 3 : 5, mat.wood, { per: 0.3, open: 0.8 }); });
  for (const l of left) { const z = sat(l.m[11]! / L); leaf(M, s.leaf, l.m, mat.leaf, l.k * grow, level === 3 ? scale(l.col, 0.9) : l.col, level === 0 ? 0 : level === 1 ? 1 : 2, mat.wood, 0.6 + 0.4 * z); }
  return M;
}
