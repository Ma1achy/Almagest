/** What hangs from floating land: leafy vines and torn roots, by alien-lands hang.ts and rope.ts (cloud/alien-lands acf744467), at rest. Known to the kind like any small plant: they grow down from their hold. */
import { leafColour } from '../../engine/matter/pigment';
import { type V3, Mesh, Rand, TAU, along, basis, mad, mix, noise, sat, scale, sub, tube, unit } from '../kit';
import { type LeafSpec, leaf } from '../leaf';
import { HOLM_TREES } from '../trees/invent';
import { PLANTS } from './plants';

export interface VineKind { leaf: LeafSpec; per: number; r: number; mat: number; wood: number; /** Clumping of leaves along the stem, m. */ tuft: number }
/** A strand that hangs from p. out: way it leaves its hold; stiff: length over which the stem keeps that way, m; wind: steady sideways push over weight; t: time, s; amp: swing at the foot, m. */
function strand(p: V3, L: number, o: { out?: V3; stiff?: number; seed?: number; wind?: [number, number]; t?: number; g?: number; amp?: number; n?: number } = {}): V3[] {
  const n = o.n ?? Math.max(6, Math.round(L / 0.6)), k = o.stiff ?? 0.25, sd = o.seed ?? 1, w = o.wind ?? [0, 0], q: V3[] = [p], d0 = unit(o.out ?? [0, 0, -1]); let c = p; const crook = 0.10 * sat(L / 6);
  for (let i = 1; i <= n; i++) { const s = L * (i - 0.5) / n, h = Math.exp(-s / k), a = noise(s * 0.5, sd * 3.3, 1, 5), b = noise(s * 0.5, sd * 3.3, 8, 5), d = unit([mix(w[0] + crook * a, d0[0], h), mix(w[1] + crook * b, d0[1], h), mix(-1, d0[2], h)]); c = mad(c, d, L / n); q.push(c); }
  return q;
}
const dirAt = (p: V3[], i: number): V3 => unit(sub(p[Math.min(i + 1, p.length - 1)]!, p[Math.max(i - 1, 0)]!));
/** Leaves along a path. level 0 all, 1 a third, 2 a twelfth, each with the same total area. */
function leafy(M: Mesh, p: V3[], k: VineKind, R: Rand, level: number, share = 1, droop = 0.8): void {
  const keep = [1, 0.33, 0.085][level]!, big = Math.sqrt(1 / keep), sd = R.u() * 90; let acc = 0; for (let i = 1; i < p.length; i++) { const L = Math.hypot(...sub(p[i]!, p[i - 1]!)); acc += L * k.per * keep * share * sat(0.55 + 1.1 * noise(i * 0.6 / Math.max(0.3, k.tuft), sd, 1, 9)) * 1.4; while (acc > R.u()) { acc -= 1; const o = mad(p[i - 1]!, sub(p[i]!, p[i - 1]!), R.u()), d = dirAt(p, i), [a, b] = basis(d), q = R.u() * TAU, x: V3 = [a[0] * Math.cos(q) + b[0] * Math.sin(q), a[1] * Math.cos(q) + b[1] * Math.sin(q), a[2] * Math.cos(q) + b[2] * Math.sin(q)], z = unit([x[0], x[1], x[2] * 0.3 - droop * (0.5 + 0.9 * R.u())]), s = big * (0.55 + 0.75 * R.u()) * (1 - 0.35 * i / p.length), t = 0.8 + 0.4 * R.u(), y = R.u(); leaf(M, k.leaf, along(z, [x[0], x[1], 0.9], mad(o, x, k.r)), k.mat, s, [t * (0.9 + 0.25 * y), t, t * (1.08 - 0.2 * y)], level === 0 ? 0 : level === 1 ? 1 : 2, k.wood, 0.9); } }
}
/** One hanging vine with side shoots, length L. */
function vine(k: VineKind, L: number, seed: number, level: number): Mesh { const M = new Mesh(), R = new Rand(seed), p = strand([0, 0, 0], L, { seed, stiff: 0.5, out: unit([0.8, 0.2, 0.3]), n: Math.max(7, Math.round(L * (level ? 1.2 : 3))) }); if (level < 2) tube(M, p, p.map((_, i) => k.r * (1 - 0.8 * i / p.length)), level ? 3 : 6, k.wood); leafy(M, p, k, R, level); const n = Math.round(L * 0.55); for (let i = 0; i < n; i++) { const j = Math.floor(R.u() * (p.length - 2)), a = R.u() * TAU, q = strand(p[j]!, L * mix(0.05, 0.22, R.u()), { seed: seed + i + 3, stiff: 0.35, out: [Math.cos(a), Math.sin(a), 0.1], n: level ? 4 : 9 }); if (level < 2) tube(M, q, q.map((_, u) => k.r * 0.45 * (1 - 0.8 * u / q.length)), 3, k.wood); leafy(M, q, k, R, level); } return M; }
/** Torn or searching roots: they thin fast, fork often, and end in fine hair. No two bend alike; soil still clings where they leave the ground. */
function root(mat: number, L: number, seed: number, level: number): Mesh { const M = new Mesh(), R = new Rand(seed * 13 + 1); const grow = (o: V3, d: V3, l: number, r: number, depth: number) => { const n = Math.max(4, Math.round(l / (level ? 1.2 : 0.4))), p: V3[] = [o], rr = [r]; let q = o, dir = d; const sd = R.u() * 99; for (let i = 0; i < n; i++) { const [a, b] = basis(dir), c = 0.55; dir = unit(mad(mad([dir[0], dir[1], dir[2] - 0.10], a, c * noise(i * 0.55, sd, 1, 3)), b, c * noise(i * 0.55, sd, 7, 3))); q = mad(q, dir, l / n); p.push(q); rr.push(r * (1 - 0.93 * ((i + 1) / n) ** 0.7)); } tube(M, p, rr, level ? 3 : depth ? 5 : 9, mat, { per: 0.5, bulge: level ? undefined : (i, a, v) => v * (1 + 0.16 * noise(i * 0.7 + sd, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 4)) }); if (depth < (level ? 1 : 3)) { const m = Math.round((depth ? 4 : 7) * (0.6 + 0.8 * R.u())); for (let i = 0; i < m; i++) { const j = 1 + Math.floor(R.u() * (n - 1)), [a, b] = basis(unit(sub(p[j]!, p[j - 1]!))), w = R.u() * TAU, x = unit(sub(p[j]!, p[j - 1]!)); grow(p[j]!, unit(mad(mad(scale(x, 0.75), a, Math.cos(w) * 0.8), b, Math.sin(w) * 0.8)), l * mix(0.2, 0.55, R.u()) * (1 - 0.5 * j / n), rr[j]! * mix(0.35, 0.7, R.u()), depth + 1); } } }; grow([0, 0, 0], unit([0.45, 0.1, -0.7]), L, 0.022 * L ** 0.75, 0); return M; }

/** Lengths that are grown, m; a strand of another length is the nearest of these, never stretched. */
export const LONG = [2, 4, 7, 12, 20, 34, 55] as const;
export const hangerOf = (is: 'vine' | 'root', L: number): string => `${is}-${LONG.reduce((a, b) => Math.abs(Math.log(b / L)) < Math.abs(Math.log(a / L)) ? b : a)}`;
const PIGMENT = HOLM_TREES['holm-1']!.pigment, LEAF = leafColour({ ...PIGMENT, chl: PIGMENT.chl * 0.8 }, 5500);
for (const L of LONG) {
  // The longest are never looked at leaf by leaf: from the second level on they have a third of their leaves, each larger.
  const level = (f: number) => f > 2 ? 2 : f > 1 || L > 7 ? 1 : 0;
  PLANTS[`vine-${L}`] = (M, R, m, f) => { const mat = m.thin('isle vine', [...LEAF.refl], [...LEAF.tran], 0.4), wood = m.skin('isle vinewood', [0.105, 0.082, 0.056], 0.85); M.add(vine({ leaf: { shape: 'heart', L: 0.17, W: 0.13, fold: 0.2, curl: 0.5, stalk: 0.35 }, per: 13, r: 0.018, mat, wood, tuft: 1.2 }, L, Math.floor(R.u() * 4) * 17 + L, level(f)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); };
  PLANTS[`root-${L}`] = (M, R, m, f) => { M.add(root(m.skin('isle root', [0.125, 0.092, 0.062], 0.9), L, Math.floor(R.u() * 4) * 11 + L, f > 1 ? 1 : 0), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); };
}
