import * as det from '../../../../core/math/det';
import { unhandled } from '../../../../core/result';
// source: cloud/living-places adea8756b living-ground/leaf.ts
import { bell, bloom, globe, petal } from '../herbs/bloom';
import { type Sent, holdingCover } from './cover';
import { type Vector3, type Affine, UNIT, Mesh, Rand, GOLD, TAU, along, transformPoint, basis, cross, dot, mad, scale, sub, tube, unit, mix, sat } from './kit';

export type Outline = 'ovate' | 'lance' | 'obovate' | 'lobed' | 'round' | 'triangle' | 'linear' | 'needle' | 'fan' | 'scale' | 'feather' | 'petal' | 'heart' | 'spoon' | 'pinna' |   'drawn';
type Metres = number;
type Radians = number;
type UnitShare = number;
export interface LeafSpec {
  shape: Outline;
  p?: number;
  q?: number;
  teeth?: number;
  L: Metres;
  W: Metres;
  stalk?: number;
  lobes?: number;
  deep?: number;
  fold?: Radians;
  curl?: Radians;
  wave?: number;
  pairs?: number;
  twice?: boolean;
}
export function half(s: LeafSpec, v: number): number {
  const b = (p: number, q: number) => { const m = p / (p + q); return det.pow(v, p) * det.pow((1 - v), q) / (det.pow(m, p) * det.pow((1 - m), q)); }, n = s.lobes ?? 0, d = s.deep ?? 0;
  switch (s.shape) {
    case 'drawn': { const e = b(s.p ?? 0.55, s.q ?? 0.95), f = n ? 1 - d * (1 - det.pow((0.5 + 0.5 * det.cos(TAU * (v * n - 0.3))), 0.55)) * Math.min(1, 4 * (1 - v)) : 1, t = s.teeth ? 1 - 0.13 * (v * s.teeth % 1) : 1; return e * f * t; }
    case 'ovate': return b(0.55, 0.95) * (n ? 1 - d * (v * n * 2 % 1) : 1); case 'lance': return b(0.6, 1.1); case 'obovate': return b(1.1, 0.42); case 'round': return Math.sqrt(Math.max(0, 1 - det.whole((2 * v - 1), 2))); case 'triangle': return (v < 0.22 ? Math.sqrt(v / 0.22) : det.pow(((1 - v) / 0.78), 0.95)) * (n ? 1 - d * (v * n * 2 % 1) : 1);
    case 'lobed': { const e = b(0.95, 0.42), w = v * n - 0.25, f = 0.5 + 0.5 * det.cos(TAU * w); return e * (1 - d * (v > 0.93 ? 0.3 : 1) * (1 - det.pow(f, 0.45))); } case 'linear': return Math.min(1, v * 8 + 0.4) * (1 - det.whole(v, 3)); case 'petal': return b(1.0, 0.3); case 'heart': return b(0.30, 0.95) * (n ? 1 - d * (v * n * 2 % 1) : 1); case 'pinna': { const f = Math.abs(det.cos(Math.PI * v * n)); return Math.min(1, 0.55 + v * 8) * det.pow((1 - v), 0.7) * (1 - d * (1 - det.pow(f, 0.6))); } case 'spoon': return b(1.6, 0.35); case 'fan': case 'feather': case 'needle': case 'scale': return b(0.5, 0.5); default: return unhandled(s.shape);
  }
}
const ROWS = (s: LeafSpec, level: number) => level ? (level === 1 ? 2 : 1) : s.shape === 'lobed' ? 7 * (s.lobes ?? 4) : s.shape === 'drawn' ? s.lobes ? 6 * s.lobes : s.teeth ? Math.min(28, 2 * s.teeth) : 8 : s.lobes ? 2 * s.lobes : s.shape === 'linear' ? 6 : 6;
export function fill(s: LeafSpec): number { const n = ROWS(s, 0), h = (i: number) => half(s, Math.min(Math.max(i / n, 1e-4), 1 - 1e-4)); let a = 0; for (let i = 0; i < n; i++) a += (h(i) + h(i + 1)) / 2 / n; return a; }
export function leaf(M: Mesh, s: LeafSpec, m: Affine, mat: number, k = 1, col: Vector3 = [1, 1, 1], level = 0, wood = mat, open = 1, leaflets?: number): void {
  const L = s.L * k, W = s.W * k / 2;
  if (s.shape === 'needle') { const y: Vector3 = [m[1]!, m[5]!, m[9]!], x: Vector3 = [m[0]!, m[4]!, m[8]!], c = (s.curl ?? 0) * L * 0.35, a = transformPoint(m, [0, -W, 0]), b = transformPoint(m, [0, W, 0]), t = transformPoint(m, [-c, 0, L]), n1 = unit(mad(x, y, -0.7)), n2 = unit(mad(x, y, 0.7)); if (level || !s.curl) { const h = transformPoint(m, [0, W * 0.8, L * 0.55]), g = transformPoint(m, [0, -W * 0.8, L * 0.55]), i = [M.vert(a, n1, -1, 0, col, open), M.vert(b, n2, 1, 0, col, open), M.vert(h, n2, 1, 0.5, col, open), M.vert(g, n1, -1, 0.5, col, open), M.vert(t, x, 0, 1, col, open)]; M.tri(i[0]!, i[1]!, i[2]!, mat); M.tri(i[0]!, i[2]!, i[3]!, mat); M.tri(i[3]!, i[2]!, i[4]!, mat); } else { const mid = (v: number, w: number) => transformPoint(m, [-c * v * v, w, L * v]); let p0 = M.vert(a, n1, -1, 0, col, open), p1 = M.vert(b, n2, 1, 0, col, open); for (let i = 1; i <= 4; i++) { const v = i / 4, w = W * (1 - det.whole(v, 4)), q0 = M.vert(mid(v, -w), n1, -1, v, col, open), q1 = M.vert(mid(v, w), n2, 1, v, col, open); M.tri(p0, p1, q1, mat); M.tri(p0, q1, q0, mat); p0 = q0; p1 = q1; } } return; }
  if (s.shape === 'feather') { feather(M, s, m, mat, k, col, level, wood, open, leaflets); return; }
  if (s.shape === 'fan') { fan(M, s, m, mat, k, col, level, open); return; }
  const st = (s.stalk ?? 0) * L, n = ROWS(s, level), F = s.fold ?? 0.25, C = s.curl ?? 0.4, wv = s.wave ?? 0, nar = level ? fill(s) / (level === 1 ? 0.5 : 0.5) : 1; let pl = -1, pm = -1, pr = -1;
  if (st && level === 0) { const r = Math.max(0.0006, L * 0.008), a = transformPoint(m, [r, 0, 0]), b = transformPoint(m, [r, 0, st]), y: Vector3 = scale([m[1]!, m[5]!, m[9]!], r * 1.6), x: Vector3 = [m[0]!, m[4]!, m[8]!], i = [M.vert(sub(a, y), x, 0, 0, col, open), M.vert(mad(a, y, 1), x, 0, 0, col, open), M.vert(mad(b, y, 1), x, 0, 0, col, open), M.vert(sub(b, y), x, 0, 0, col, open)]; M.tri(i[0]!, i[1]!, i[2]!, wood); M.tri(i[0]!, i[2]!, i[3]!, wood); }
  if (level === 2) { const w = W * nar, x: Vector3 = unit([m[0]!, m[4]!, m[8]!]), b = C * 0.5, k = [M.vert(transformPoint(m, [0, 0, st]), x, 0, 0, col, open), M.vert(transformPoint(m, [-L * b * 0.25, -w, st + L * 0.5]), x, -1, 0.5, col, open), M.vert(transformPoint(m, [-L * b, 0, st + L * det.cos(b * 0.6)]), x, 0, 1, col, open), M.vert(transformPoint(m, [-L * b * 0.25, w, st + L * 0.5]), x, 1, 0.5, col, open)]; M.tri(k[0]!, k[1]!, k[2]!, mat); M.tri(k[0]!, k[2]!, k[3]!, mat); return; }
  for (let i = 0; i <= n; i++) {
    const v = i / n, a = C * v, z = st + (C > 1e-3 ? L * det.sin(a) / C : L * v), x = C > 1e-3 ? -L * (1 - det.cos(a)) / C : 0, w = level ? (level === 1 ? (i === 1 ? W * nar : 0) : W * nar * 0.5) : W * half(s, Math.min(Math.max(v, 1e-4), 1 - 1e-4)), rip = wv * W * det.sin(v * 17 + 1), up = w * det.sin(F), sd = w * det.cos(F), nx = det.cos(a), nz = det.sin(a);
    const P = (yy: number, h: number): Vector3 => transformPoint(m, [x + h * nx, yy, z + h * nz]), N = (q: number): Vector3 => { const f = q * F; return unit([m[0]! * nx * det.cos(f) + m[1]! * -det.sin(f) + m[2]! * nz * det.cos(f), m[4]! * nx * det.cos(f) + m[5]! * -det.sin(f) + m[6]! * nz * det.cos(f), m[8]! * nx * det.cos(f) + m[9]! * -det.sin(f) + m[10]! * nz * det.cos(f)]); };
    const l = M.vert(P(-sd, up + rip), N(-1), -1, v, col, open), c = M.vert(P(0, 0), N(0), 0, v, col, open), r = M.vert(P(sd, up - rip), N(1), 1, v, col, open); if (i) { if (i > 1 || w >= 0) { M.tri(pl, pm, c, mat); M.tri(pl, c, l, mat); M.tri(pm, pr, r, mat); M.tri(pm, r, c, mat); } } pl = l; pm = c; pr = r;
  }
}
function feather(M: Mesh, s: LeafSpec, m: Affine, mat: number, k: number, col: Vector3, level: number, wood: number, open: number, leaflets = Infinity): void {
  const L = s.L * k, W = s.W * k / 2, n = Math.min(leaflets, Math.max(2, level ? Math.ceil((s.pairs ?? 8) / (level === 1 ? 2 : 5)) : s.pairs ?? 8)), C = s.curl ?? 0.6, wide = (s.pairs ?? 8) / n, st = (s.stalk ?? 0.12), P = (v: number): Vector3 => { const a = C * v; return [C > 1e-3 ? -L * (1 - det.cos(a)) / C : 0, 0, C > 1e-3 ? L * det.sin(a) / C : L * v]; }, pts: Vector3[] = [], rad: number[] = [], q = level ? 3 : 7;
  for (let i = 0; i <= q; i++) { pts.push(transformPoint(m, P(i / q))); rad.push(L * 0.0065 * (1 - 0.85 * i / q)); } if (leaflets === Infinity) tube(M, pts, rad, 3, wood, { col, open });
  for (let i = 0; i <= n; i++) for (const sd of i === n ? [0] : [-1, 1]) { const v = st + (1 - st) * (i + 0.5 + 0.12 * sd) / (n + 0.5), a = C * v, e = det.pow(det.sin(Math.PI * det.pow(Math.min(1, 0.12 + 0.88 * (v - st) / (1 - st)), 0.7)), 0.7), l = Math.max(0.12, e) * W, t: Vector3 = [-det.sin(a), 0, det.cos(a)], nn: Vector3 = [det.cos(a), 0, det.sin(a)], y: Vector3 = [0, 1, 0], fw = 0.35 + 0.5 * v, d = sd ? unit(mad(mad(scale(y, sd * det.cos(fw)), t, det.sin(fw)), nn, 0.16)) : t, o = transformPoint(m, P(Math.min(v, 1))), D: Vector3 = [m[0]! * d[0] + m[1]! * d[1] + m[2]! * d[2], m[4]! * d[0] + m[5]! * d[1] + m[6]! * d[2], m[8]! * d[0] + m[9]! * d[1] + m[10]! * d[2]], U: Vector3 = [m[0]! * nn[0] + m[2]! * nn[2], m[4]! * nn[0] + m[6]! * nn[2], m[8]! * nn[0] + m[10]! * nn[2]];
    const fr = along(D, U, o); if (s.twice && level < 2) leaf(M, { shape: 'pinna', L: l, W: Math.min(l * 0.17, 0.62 * L * (1 - st) / n), lobes: level ? 0 : Math.max(5, Math.min(13, Math.round(l / 0.009))), deep: 0.55, curl: 0.35, fold: 0.12 }, fr, mat, 1, col, level + 1, wood, open); else { const one: LeafSpec = { shape: 'lance', L: l, W: l * (s.deep ?? 0.24) * (level ? wide : 1), fold: 0.12, curl: 0.45 }; blade(M, one, fr, mat, col, level ? 1 : 3, open); } }
}
export function blade(M: Mesh, s: LeafSpec, m: Affine, mat: number, col: Vector3, n: number, open = 1): void { const C = s.curl ?? 0; let a = -1, b = -1; for (let i = 0; i <= n; i++) { const v = i / n, q = C * v, z = C > 1e-3 ? s.L * det.sin(q) / C : s.L * v, x = C > 1e-3 ? -s.L * (1 - det.cos(q)) / C : 0, w = s.W / 2 * (n === 1 ? (i ? 0.25 : 1) : Math.max(half(s, Math.min(Math.max(v, 0.06), 0.999)), i === 0 ? 0.35 : 0)), N: Vector3 = [det.cos(q), 0, det.sin(q)], nn: Vector3 = unit([m[0]! * N[0] + m[2]! * N[2], m[4]! * N[0] + m[6]! * N[2], m[8]! * N[0] + m[10]! * N[2]]), c = M.vert(transformPoint(m, [x, -w, z]), nn, -1, v, col, open), d = M.vert(transformPoint(m, [x, w, z]), nn, 1, v, col, open); if (i) { M.tri(a, b, d, mat); M.tri(a, d, c, mat); } a = c; b = d; } }
function fan(M: Mesh, s: LeafSpec, m: Affine, mat: number, k: number, col: Vector3, level: number, open: number): void {
  const L = s.L * k / 1.6, n = s.lobes ?? 5, d = s.deep ?? 0.5, q = level ? 6 : n * 8, st = (s.stalk ?? 0.5) * L, C = s.curl ?? 0.4, c0 = M.vert(transformPoint(m, [0, 0, st]), unit([m[0]!, m[4]!, m[8]!]), 0, 0, col, open), ring: number[] = [];
  for (let i = 0; i <= q; i++) { const a = -2.55 + 5.1 * i / q, f = level ? 0.80 : 1 - d * det.pow(Math.min(1, 1.3 * Math.abs(((a / 5.1 * n + 50.5) % 1) * 2 - 1)), 0.8) * (1 + (i % 2 ? 0.14 : 0)), r = L * f * (0.55 + 0.45 * det.pow(det.cos(a / 2), 1.2)) * (level ? 0.9 : 1), y = r * det.sin(a) * s.W / s.L, z = st + r * det.cos(a), b = det.whole((r / L), 2); ring.push(M.vert(transformPoint(m, [-C * 0.35 * L * b + 0.12 * L * Math.abs(det.sin(a)) * (s.fold ?? 0.3), y, z]), unit([m[0]! + 0.5 * C * b * m[2]!, m[4]! + 0.5 * C * b * m[6]!, m[8]! + 0.5 * C * b * m[10]!]), y / L, (z - st) / L, col, open)); }
  for (let i = 0; i < q; i++) M.tri(c0, ring[i]!, ring[i + 1]!, mat);
}

export interface ShootSpec {
  len: Metres;
  r: Metres;
  side: number;
  angle: Radians;
  part: number;
  set: 'spiral' | 'flat' | 'pairs' | 'tuft';
  gap: Metres;
  bare?: UnitShare;
  lean: Radians;
  sag?: Radians;
  crook?: number;
  level?: UnitShare;
  hang?: UnitShare;
  vary?: number;
  taper?: number;
  extra?: {
    kind: 'cone' | 'blossom' | 'catkin' | 'thorn' | 'acorn' | 'berry' | 'umbel' | 'rose' | 'posy' | 'flame' | 'plume' | 'spike';
    share: UnitShare;
    size: Metres;
  };
}
export interface LeafAt { m: Affine; k: number; col: Vector3; rank: number }
export interface Shoot { stems: { p: Vector3[]; r: number[] }[]; leaves: LeafAt[]; ends: { p: Vector3; d: Vector3 }[]; spec: ShootSpec; leaf: LeafSpec }
export function shoot(S: ShootSpec, l: LeafSpec, seed: number): Shoot {
  const R = new Rand(seed), out: Shoot = { stems: [], leaves: [], ends: [], spec: S, leaf: l }, up: Vector3 = unit([1, 0, 0.25]);
  const stem = (o: Vector3, d: Vector3, len: number, r: number, depth: number) => {
    const n = Math.max(3, Math.round(len / 0.05)), p: Vector3[] = [o], rr = [r]; let q = o, dir = d; for (let i = 0; i < n; i++) { dir = unit([dir[0] + (S.crook ?? 0.12) * (R.u() - 0.5) * 2 - (S.sag ?? 0) / n, dir[1] + (S.crook ?? 0.12) * (R.u() - 0.5) * 2, dir[2] + (S.crook ?? 0.12) * (R.u() - 0.5)]); q = mad(q, dir, len / n); p.push(q); rr.push(r * (1 - 0.7 * (i + 1) / n)); } out.stems.push({ p, r: rr }); out.ends.push({ p: q, d: dir });
    const pos = (t: number): { p: Vector3; d: Vector3 } => { const x = Math.min(t * n, n - 1e-6), i = Math.floor(x); return { p: mad(p[i]!, sub(p[i + 1]!, p[i]!), x - i), d: unit(sub(p[i + 1]!, p[i]!)) }; };
    const k = Math.max(1, Math.round(len * (1 - (depth ? 0.1 : S.bare ?? 0.15)) / S.gap)), t0 = depth ? 0.1 : S.bare ?? 0.15; let ph = R.u() * TAU;
    for (let i = 0; i < k; i++) { const f = S.set === 'tuft' ? 1 - (1 - i / k) * 0.35 : (i + 0.5 * R.u() + 0.3) / k, c = pos(t0 + (1 - t0) * Math.min(f, 0.999)), size = (1 + (S.vary ?? 0.25) * (R.u() - 0.5) * 2) * (1 - (S.taper ?? 0.3) * det.whole(f, 3));
      const one = (a: number) => { let x: Vector3; if (S.set === 'flat') x = scale(unit(cross(c.d, up)), a); else { const [b1, b2] = basis(c.d); x = mad(scale(b1, det.cos(a)), b2, det.sin(a)); } const lean = S.lean * (S.set === 'tuft' ? 1.15 - 0.75 * f : 1) + 0.25 * (R.u() - 0.5); let dl = unit(mad(scale(c.d, det.cos(lean)), x, det.sin(lean))); if (S.hang) dl = unit(mad(dl, up, -S.hang * (0.6 + R.u()))); let nn: Vector3 = unit(mad(c.d, dl, -dot(c.d, dl))); const lv = (S.level ?? 0.6), j: Vector3 = [R.u() - 0.5, R.u() - 0.5, R.u() - 0.5]; nn = unit([mix(nn[0], up[0], lv) + 0.7 * j[0], mix(nn[1], up[1], lv) + 0.7 * j[1], mix(nn[2], up[2], lv) + 0.7 * j[2]]); const t = 0.86 + 0.28 * R.u(), y = R.u(); out.leaves.push({ m: along(dl, nn, c.p), k: size, col: [t * (0.93 + 0.2 * y), t, t * (1.1 - 0.25 * y)], rank: R.u() }); };
      if (S.set === 'pairs') { one(ph); one(ph + Math.PI); ph += Math.PI / 2; } else if (S.set === 'flat') one(i % 2 ? 1 : -1); else { one(ph); ph += GOLD; } }
    if (depth < 1) for (let i = 0; i < S.side; i++) { const t = t0 + (0.92 - t0) * (i + R.u() * 0.6) / S.side, c = pos(t), a = S.set === 'flat' ? (i % 2 ? 0.5 : -0.5) * Math.PI : ph + i * GOLD, w = unit(cross(c.d, up)), h = cross(w, c.d), x: Vector3 = S.set === 'flat' ? scale(w, i % 2 ? 1 : -1) : mad(scale(w, det.cos(a)), h, det.sin(a)), an = S.angle * (0.8 + 0.4 * R.u()); stem(c.p, unit(mad(scale(c.d, det.cos(an)), x, det.sin(an))), len * S.part * (1.05 - 0.6 * t) * (0.8 + 0.4 * R.u()), r * 0.55, depth + 1); }
  };
  stem([0, 0, 0], [0, 0, 1], S.len, S.r, 0); return out;
}
// source: OURS, a shoot told so costs about the same whatever its leaf: no more than `most` leaves, and `keep` of its own where that is given, each wider for those left out
// A leaf of many leaflets is then flat blades along its rib, `leaflets` pairs of them and one at its end; with none of them, one blade of its outline.
export interface Alike { readonly most?: number; readonly keep?: number; readonly leaflets?: number }
export const FLAT: ReadonlySet<string> = new Set(['umbel', 'rose', 'posy', 'blossom']);
// source: measure.py (level 3 area reduced 20%)
// source: OURS, the stalk and the midrib of a leaf are green and bend with it, so they are leaf and not wood where no paint of their own is given
interface ShootPaints { leaf: number; wood: number; extra?: number; rib?: number }
export function drawShoot(s: Shoot, mat: ShootPaints, level: number, bare = 0, M = new Mesh(), sent: Sent = () => [1, 1, 1], alike?: Alike): Mesh {
  if (!level) return thinnedShoot(s, mat, 0, bare, M);
  M.add(holdingCover(thinnedShoot(s, mat, level, bare, new Mesh(), alike), thinnedShoot(s, mat, 0, bare), { sharedOutBy: sent }), UNIT);
  return M;
}
export function thinnedShoot(s: Shoot, mat: ShootPaints, level: number, bare = 0, M = new Mesh(), alike?: Alike): Mesh {
  const keep = alike?.keep ?? (s.leaf.shape === 'needle' ? [1, 1, 0.07, 0.014] : [1, 1, 0.25, 0.07])[level]!, L = s.spec.len, full = s.leaves.filter(l => l.rank * 0.999 >= bare), want = Math.max(Math.min(3, full.length), Math.min(alike?.most ?? Infinity, Math.round(full.length * keep))), left = keep === 1 ? full : Array.from({ length: want }, (_, i) => full[Math.floor((i + 0.5) / want * full.length)]!), sq = (a: LeafAt[]) => a.reduce((q, l) => q + l.k * l.k, 0), few = level === 3 && s.leaf.shape !== 'needle' ? 0.89 : 1, grow = few * Math.sqrt(sq(s.leaves) * (1 - bare) / Math.max(1e-6, sq(left)));
  s.stems.forEach((t, i) => { if (level === 3 || (level === 2 && i > 1)) return; tube(M, level ? [t.p[0]!, t.p[t.p.length >> 1]!, t.p[t.p.length - 1]!] : t.p, level ? [t.r[0]!, t.r[t.r.length >> 1]!, t.r[t.r.length - 1]!] : t.r, level ? 3 : 5, mat.wood, { per: 0.3, open: 0.8 }); });
    const as: LeafSpec = alike?.leaflets === 0 && (s.leaf.shape === 'feather' || s.leaf.shape === 'fan') ? { shape: 'ovate', L: s.leaf.L, W: s.leaf.W, stalk: s.leaf.stalk, curl: s.leaf.curl } : s.leaf;
  for (const l of left) { const z = sat(l.m[11]! / L); leaf(M, as, l.m, mat.leaf, l.k * grow, level === 3 ? scale(l.col, 0.9) : l.col, level === 0 ? 0 : level === 1 ? 1 : 2, mat.rib ?? mat.leaf, 0.6 + 0.4 * z, alike?.leaflets); }
  // source: ESTIMATE, blossom and fruit stand all year on every tree, near and far; they are to come by the clock and the year of the place, from a season in the record of each species
  // source: OURS, a shoot told by few leaves tells each of its blossoms and fruits by one flat blade of the same width, or its largest leaves would take their colour
  if (alike && level > 1 && s.spec.extra) { const { kind, share, size } = s.spec.extra, R = new Rand(99), flat = FLAT.has(kind), wide = flat ? 2 * size : size; for (const t of s.ends) { if (R.u() > share) continue; const [a] = basis(t.d); leaf(M, { shape: 'round', L: wide, W: flat ? wide : 0.3 * wide, curl: 0 }, flat ? along(a, t.d, mad(t.p, a, -wide / 2)) : along(t.d, a, t.p), mat.extra ?? mat.wood, 1, [1, 1, 1], 2); } }
  const e = s.spec.extra; if (e && level < (alike ? 2 : 3)) { const R = new Rand(99); for (const t of s.ends) { if (R.u() > e.share) continue; tip(M, e.kind, t.p, t.d, e.size, mat.extra ?? mat.wood, mat.leaf, level, R); } } return M;
}
function petal5(M: Mesh, o: Vector3, d: Vector3, r: number, mat: number, q: number): void { const [a, b] = basis(d), c = M.vert(o, d, 0, 0); let f = -1, l = -1; for (let i = 0; i <= 10; i++) { const t = q + TAU * i / 10, k = i % 2 ? r * 0.55 : r, v = M.vert(mad(mad(mad(o, a, k * det.cos(t)), b, k * det.sin(t)), d, r * 0.15), d, 0, 0.8); if (l >= 0) M.tri(c, l, v, mat); if (f < 0) f = v; l = v; } }
function tip(M: Mesh, kind: string, p: Vector3, d: Vector3, size: number, mat: number, green: number, level: number, R: Rand): void {
  if (kind === 'thorn') { for (let i = 0; i < 4; i++) { const [a, b] = basis(d), q = R.u() * TAU, x = unit(mad(mad(d, a, det.cos(q)), b, det.sin(q))); tube(M, [p, mad(p, x, size)], [size * 0.03, 0.0002], 3, mat, {}); } return; }
  const far = level === 0 ? 1.5 : 3, side = (e: number): Vector3 => { const [a, b] = basis(d), q = R.u() * TAU; return unit(mad(mad(scale(d, det.cos(e)), a, det.sin(e) * det.cos(q)), b, det.sin(e) * det.sin(q))); };
  if (kind === 'blossom') { for (let j = 0; j < (level ? 2 : 5); j++) { const x = side(0.3 + 0.9 * R.u()), o = mad(p, x, size * 1.6); if (!level) tube(M, [p, o], [size * 0.03, size * 0.03], 3, green); bloom(M, R, o, unit(mad(x, d, 0.3)), { n: 5, p: { L: size, W: size * 0.46, open: 1.0 + 0.35 * R.u(), curl: 0.3, wide: 0.6, claw: 0.2, dish: 0.35, ruff: 0.12, notch: 0.08, foot: [1, 0.8, 0.8] }, stamens: level ? 0 : 9, reach: 0.6 }, mat, green, far); } return; }
  if (kind === 'rose') { const x = side(0.4); bloom(M, R, mad(p, x, size * 0.6), x, { n: 5, p: { L: size, W: size * 0.52, open: 1.15, curl: 0.25, wide: 0.7, claw: 0.15, dish: 0.3, ruff: 0.12, notch: 0.16, foot: [1.4, 1.9, 1.7], tip: [1, 0.8, 0.9] }, stamens: level ? 0 : 26, reach: 0.4 }, mat, green, far); return; }
  if (kind === 'posy') { for (let j = 0; j < (level ? 6 : 13); j++) { const x = side(1.25 * Math.sqrt((j + 0.5) / 13)), o = mad(p, x, size * 1.2); if (!level) tube(M, [p, o], [size * 0.04, size * 0.04], 3, green); bloom(M, R, o, x, { n: 5, p: { L: size, W: size * 0.36, open: 0.45, curl: 0.95, wide: 0.6, claw: 0.3, dish: 0.3, ruff: 0.15 }, stamens: level ? 0 : 7, reach: 1.0 }, mat, mat, far); } return; }
  if (kind === 'umbel') { const n0 = level ? 26 : 90; for (let j = 0; j < n0; j++) { const [a, b] = basis(d), q = j * GOLD, z = Math.sqrt((j + 0.5) / n0), x = mad(scale(a, det.cos(q)), b, det.sin(q)), o = mad(mad(p, x, z * size * 0.8), d, size * (0.55 - 0.12 * z * z)); if (!level && j % 6 === 0) tube(M, [p, o], [size * 0.011, size * 0.006], 3, green); petal5(M, o, d, size * (level ? 0.075 : 0.042), mat, q); } return; }
  if (kind === 'flame' || kind === 'spike' || kind === 'plume') { const n0 = (kind === 'plume' ? 160 : 46) >> (level ? 2 : 0), w = kind === 'flame' ? 0.16 : 0.13; tube(M, [p, mad(p, d, size)], [size * 0.02, size * 0.01], 3, green); for (let j = 0; j < n0; j++) { const [a, b] = basis(d), q = j * GOLD, t = j / n0, x = mad(scale(a, det.cos(q)), b, det.sin(q)), o = mad(mad(p, d, size * (0.15 + 0.85 * t)), x, size * w * 0.3 * (1 - t)), l = size * w * (1.15 - 0.7 * t) * (level ? 1.7 : 1); if (level || kind === 'plume') petal(M, o, d, x, { L: l * 0.6, W: l * 0.25, open: 0.8, curl: 0.3 }, mat, 3, j); else bell(M, o, unit(mad(x, d, kind === 'flame' ? 0.6 : 0.9)), l, v => 0.45 + 0.5 * v, l * 0.20, 5, 0.5, mat, 2); } return; }
  if (kind === 'berry') { const m0 = level ? 4 : 11; for (let j = 0; j < m0; j++) { const x = side(1.2 * R.u()), o = mad(p, unit([x[0] - 0.7, x[1], x[2]]), size * (1.2 + 2.6 * R.u())); if (!level) tube(M, [p, o], [size * 0.06, size * 0.05], 3, green); globe(M, o, [size * 0.5, size * 0.5, size * 0.5], mat, level ? 2 : 5); } return; }
  const n = level ? 5 : 14, down: Vector3 = kind === 'cone' || kind === 'catkin' ? unit([d[0] - 1.2, d[1], d[2]]) : d, len = kind === 'catkin' ? size : size, w = kind === 'catkin' ? size * 0.07 : kind === 'cone' ? size * 0.2 : size * 0.4;
  if (kind === 'cone') { const [a, b] = basis(down); for (let i = 0; i < (level ? 14 : 70); i++) { const t = i / (level ? 14 : 70), q = i * GOLD, r = w * det.pow(det.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)), 0.7), x = mad(scale(a, det.cos(q)), b, det.sin(q)), o = mad(mad(p, down, len * t), x, r * 0.55); leaf(M, { shape: 'round', L: len * 0.17 * (level ? 2 : 1), W: len * 0.2 * (level ? 2 : 1), curl: -0.6, fold: -0.2 }, along(unit(mad(down, x, 0.9)), x, o), mat, 1, [1, 1, 1], level ? 2 : 1); } }
  else { const pts: Vector3[] = [], r: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(mad(p, down, len * t)); r.push(w * Math.sqrt(Math.max(0.01, 1 - det.whole((2 * t - 1), 2))) * (kind === 'catkin' ? 0.8 + 0.4 * (i % 2) : 1)); } tube(M, pts, r, level ? 4 : 8, mat, {}); } void green;
}
export { sat };
