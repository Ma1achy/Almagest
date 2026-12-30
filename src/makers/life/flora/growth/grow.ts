// source: cloud/living-places adea8756b, photoreal/tools/objects/living-ground/grow.ts
// A tree's skeleton from species, age, seed, light and wind history. Crowns fill the lit space their neighbours leave (space colonisation, Runions 2007);
// conifers add a whorl a year; palms, joshua trees and columns have rules of their own. Thickness follows the pipe law. No state is kept: same input, same tree.
import { atOnce } from '../../../cosmos/galaxy/slices';
import { tape } from '../../../../core/tape/record';
import { type Vector3, type Affine, Mesh, Rand, GOLD, TAU, UNIT, add, along, basis, clamp, cross, dot, len, mad, mix, noise, rot, sat, scale, smooth, sub, tube, unit } from './kit';
import type { ShootSpec, LeafSpec } from './leaf';
import type { Pigment } from '../places/light';
import type { BarkSpec } from './bark';

type Metres = number;
type Radians = number;
type Celsius = number;
type UnitShare = number;
export interface Species {
  name: string;
  latin: string;
  form: 'crown' | 'whorl' | 'palm' | 'fork' | 'column';
  H: Metres;
  D: Metres;
  R: Metres;
  base: UnitShare;
  profile: (t: number) => number;
  limbs: number;
  angle: [Radians, Radians];
  reach: UnitShare;
  lead: number;
  crook: number;
  clumps: number;
  clump: number;
  marks: number;
  up: number;
  sag: number;
  lai: number;
  tip: Metres;
  hollow: UnitShare;
  whorl?: { gap: Metres; n: number; side: number; droop: number; lift: number; hang: number };
  strands?: Metres;
  tips?: [Vector3, number];
  stilts?: number;
  arch?: number;
  roots?: number;
  flare?: number;
  bottle?: number;
  stems?: number;
  even?: UnitShare;
  fine?: number;
  planks?: number;
  folds?: number;
  leaf: LeafSpec;
  shoot: ShootSpec;
  pigment: Pigment;
  paint?: string;
  red?: number;
  evergreen?: boolean;
  felt?: UnitShare;
  bark: BarkSpec;
  gloss?: number;
  niche: { T: Celsius; dT: Celsius; wet: UnitShare; dw: UnitShare; shade: UnitShare; salt?: boolean };
}
export interface Place {
  age: number;
  seed: number;
  crowd: UnitShare;
  side?: Vector3;
  lean?: number;
  wind?: Vector3;
  gale?: UnitShare;
  g?: number;
  storm?: UnitShare;
  dieback?: UnitShare;
  browse?: Metres;
  ivy?: UnitShare;
  epi?: UnitShare;
  liana?: UnitShare;
  snag?: boolean;
  T?: Celsius;
}
export interface ShootAt { node: number; m: Affine; kind: number; tint: Vector3;   lit: number }
export class Skel {
  P: Vector3[] = []; up: number[] = []; r: number[] = []; ord: number[] = []; dead: boolean[] = []; at: ShootAt[] = []; H = 0; R = 0; base = 0; D = 0;
    roots: { p: Vector3[]; r: number[] }[] = [];   toes: { a: number; k: number }[] = [];
  node(p: Vector3, up: number, ord: number, r = 0, dead = false): number { this.P.push(p); this.up.push(up); this.ord.push(ord); this.r.push(r); this.dead.push(dead); return this.P.length - 1; }
  get n(): number { return this.P.length; }
}
export const sizeAt = (age: number): { h: number; d: number } => ({ h: (1 - Math.exp(-3.1 * clamp(age, 0.02, 1.4))) / (1 - Math.exp(-3.1)), d: clamp(age, 0.02, 1.6) ** 0.95 });

export function dimensions(S: Species, E: Place, R = new Rand(E.seed * 7919 + 13)): Skel {
  const K = new Skel(), z = sizeAt(E.age), g = E.g ?? 1; K.H = S.H * z.h * (1 + 0.22 * E.crowd * (S.form === 'crown' ? 1 : 0.3)) * (0.88 + 0.24 * R.u()) * g ** -0.33 * (1 - 0.35 * (E.gale ?? 0)); K.D = S.D * z.d * (1 - 0.35 * E.crowd) * g ** 0.25 * (0.9 + 0.2 * R.u()); K.R = S.R * z.h ** 0.9 * (1 - 0.48 * E.crowd) * (0.9 + 0.2 * R.u()) * g ** -0.2; K.base = K.H * mix(S.base, Math.max(S.base, S.form === 'whorl' ? 0.45 : 0.52), E.crowd) * smooth(0, 0.35, E.age + 0.1);
  return K;
}
const skel = (K: Skel) => ({ P: K.P.flat(), up: K.up, ord: K.ord, r: K.r, shoots: K.at.length });
export const grow = (S: Species, E: Place): Skel => atOnce(growing(S, E));
export function* growing(S: Species, E: Place): Generator<undefined, Skel> {
  const R = new Rand(E.seed * 7919 + 13), K = dimensions(S, E, R);
  tape?.step('size', { species: S.name, age: E.age, crowd: E.crowd }, { H: K.H, R: K.R, base: K.base, D: K.D });
  if (S.form === 'crown') yield* crown(S, E, K, R); else if (S.form === 'whorl') whorls(S, E, K, R); else if (S.form === 'palm') palm(S, E, K, R); else if (S.form === 'fork') fork(S, E, K, R); else column(S, E, K, R); tape?.step('axes', { form: S.form }, skel(K)); hurt(S, E, K); tape?.step('damage', { snag: E.snag, storm: E.storm, dieback: E.dieback, browse: E.browse }, skel(K)); if (E.gale && E.wind && S.form !== 'column') flag(K, E); tape?.step('wind', { gale: E.gale, wind: E.wind }, skel(K)); foot(S, K, R); tape?.step('roots', { roots: S.roots, stilts: S.stilts }, { roots: K.roots }); return K;
}
export const stubM = (E: Place, K: Pick<Skel, 'H'>, R = new Rand(E.seed * 131 + 9)): number => K.H * (0.45 + 0.45 * R.u());
function hurt(S: Species, E: Place, K: Skel): void {
  if (E.snag) { const R = new Rand(E.seed * 131 + 9), top = stubM(E, K, R), keep = 0.018 + 0.03 * R.u(); K.at = []; for (let i = 1; i < K.n; i++) { const u = K.up[i]!; K.dead[i] = true; if (u >= 0 && (K.r[u]! < 0 || K.r[i]! < keep || (K.ord[i] === 0 && K.P[i]![2] > top) || (K.ord[i] === 1 && K.ord[u] === 0 && R.u() < 0.35))) K.r[i] = -1; } return; }
  if (!(E.storm || E.dieback || E.browse)) return; const R = new Rand(E.seed * 131 + 7), n = K.n, state = new Uint8Array(n), w = new Float64Array(n).fill(1); for (let i = n - 1; i > 0; i--) if (K.up[i]! >= 0) w[K.up[i]!]! += w[i]!; const all = w[0]!;
  if (S.form === 'crown' || S.form === 'whorl') { const bough: number[] = []; for (let i = 1; i < n; i++) if (K.up[i]! >= 0 && K.ord[i]! > 0 && !K.dead[i] && w[i]! > all * 0.006 && w[i]! < all * 0.16 && w[K.up[i]!]! > w[i]! * 1.4) bough.push(i); const pick = (m: number, s: number) => { for (let q = 0; q < m && bough.length; q++) state[bough.splice(Math.floor(R.u() * bough.length), 1)[0]!] = s; }; pick(Math.round((E.storm ?? 0) * bough.length * 0.10 + (E.storm ?? 0) * R.u()), 1); pick(Math.round((E.dieback ?? 0) * bough.length * 0.22), 3); if (R.u() < (E.storm ?? 0) * 0.3) { let t = -1; for (let i = 0; i < n; i++) if (K.ord[i] === 0 && K.P[i]![2] > K.H * (0.55 + 0.3 * R.u())) { t = i; break; } if (t > 0) state[t] = 1; } }
  const run = new Uint16Array(n); for (let i = 1; i < n; i++) { const u = K.up[i]!; if (u < 0) continue; if (state[u] && !state[i]) { state[i] = state[u]!; run[i] = run[u]! + 1; } if (state[i] === 1 && run[i]! > 1 + i % 3) state[i] = 2; if (state[i] === 1 || state[i] === 3) K.dead[i] = true; if (state[i] === 3 && w[i]! < 3 && (i * 0.618) % 1 < 0.6) state[i] = 2; if (state[i] === 2) K.r[i] = -1; }
  K.at = K.at.filter(a => !state[a.node] && !(E.browse && K.P[a.node]![2] < E.browse * (0.85 + 0.3 * ((a.node * 0.618) % 1)) && K.H > E.browse * 1.6));
}
function flag(K: Skel, E: Place): void { const w = E.wind!, k = E.gale!, was = K.at.map(a => { const p = K.P[a.node]!; return (p[0] * w[0] + p[1] * w[1]) / K.R; }); for (let i = 0; i < K.n; i++) { const p = K.P[i]!, h = p[2] / K.H, b = 0.55 * k * K.H * h * h, side = (p[0] * w[0] + p[1] * w[1]); K.P[i] = [p[0] + w[0] * (b + (side < 0 ? -0.55 * side * k : 0)), p[1] + w[1] * (b + (side < 0 ? -0.55 * side * k : 0)), p[2] * (1 - 0.12 * k * h)]; }
  for (const a of K.at) { const p = K.P[a.node]!; a.m = a.m.slice(); a.m[3] = p[0]; a.m[7] = p[1]; a.m[11] = p[2]; } K.at = K.at.filter((_, i) => { const s = was[i]!; return !(s < 0.1 && ((i * 0.618) % 1) < k * 0.6); }); }
function axis(K: Skel, R: Rand, from: number, d: Vector3, L: number, step: number, crook: number, bend: (t: number) => Vector3, ord: number, dead = false): number[] {
  const n = Math.max(2, Math.round(L / step)), ids: number[] = [], f = 1 / Math.max(0.7, L * 0.24); let q = K.P[from]!, i = from, dir = unit(d); const s0 = R.u() * 100; for (let k = 1; k <= n; k++) { const t = k / n, w = L * t * f + s0, [a, b] = basis(dir), c = crook * 0.75 * smooth(0, 0.12, t); dir = unit(add(dir, bend(t))); q = mad(q, unit(mad(mad(dir, a, c * (noise(w, 0.3, s0, 3) + 0.4 * noise(w * 2.7, 0.3, s0, 6))), b, c * (noise(w, 9.3, s0, 4) + 0.4 * noise(w * 2.7, 9.3, s0, 7)))), L / n); i = K.node(q, i, ord, 0, dead); ids.push(i); } return ids; }

function* crown(S: Species, E: Place, K: Skel, R: Rand): Generator<undefined, void> {
  const step = clamp(K.H / 85, 0.05, 0.26), g = E.g ?? 1, H = K.H, B = K.base, C = H - B, stems = S.stems ?? 1, side = E.side ?? [0, 0, 0], lean = E.lean ?? 0;
  const ph = R.u() * 100, wide = (t: number, a: number) => K.R * S.profile(t) * (1 + 0.24 * noise(Math.cos(a) * 1.3 + ph, Math.sin(a) * 1.3, t * 2.2, 5)) * (1 + 0.55 * lean * (Math.cos(a) * side[0] + Math.sin(a) * side[1])), marks: Vector3[] = [], cl: { c: Vector3; r: number }[] = [], nc = Math.max(5, Math.round(S.clumps * (0.4 + 0.6 * E.age)));
  for (let i = 0, tries = 0; i < nc && tries < 4000; tries++) { const t = R.u() ** 0.95, a = R.u() * TAU, w = wide(t, a), rr = Math.sqrt(mix(S.hollow, 1, R.u() ** 0.7)), r = S.clump * K.R * (0.6 + 0.8 * R.u()) * (0.4 + 0.6 * Math.min(1, S.profile(t))); if (R.u() > 0.25 + S.profile(t)) continue; const e = Math.max(0, w - r * 0.45) * rr, c: Vector3 = [Math.cos(a) * e, Math.sin(a) * e, B + C * t * 0.97 - r * 0.25]; if (i > 6 && cl.some(o => len(sub(o.c, c)) < 0.55 * (o.r + r) * (tries > 1500 ? 0.5 : 1))) continue; cl.push({ c, r }); i++; }
  const want = Math.round(S.marks * (S.fine ?? 1.9) * (0.25 + 0.75 * E.age ** 1.2)); for (let i = 0; i < want; i++) { if (R.u() < (S.even ?? 0.5)) { const t = R.u() ** 0.92, a = R.u() * TAU; if (R.u() > 0.15 + S.profile(t) ** 2) { i--; continue; } const e = wide(t, a) * Math.sqrt(mix(S.hollow * 0.7, 1, R.u() ** 0.6)) * 0.97; marks.push([Math.cos(a) * e, Math.sin(a) * e, B + C * t * 0.97]); continue; } const o = cl[Math.floor(R.u() * cl.length)]!, v = R.dir(), r = o.r * R.u() ** 0.42; marks.push([o.c[0] + v[0] * r, o.c[1] + v[1] * r, Math.max(B * 0.75, o.c[2] + v[2] * r * 0.72)]); }
  const tops: number[] = []; for (let s = 0; s < stems; s++) {
    const root = K.node([stems > 1 ? 0.12 * (R.u() - 0.5) : 0, stems > 1 ? 0.12 * (R.u() - 0.5) : 0, -0.25], -1, 0), a0 = s * GOLD + R.u(), out = stems > 1 ? (0.15 + 0.95 * Math.sqrt((s + 0.5) / stems)) * K.R / K.H : 0.05 * R.u() * (1 + S.crook * 3), top = B + C * mix(0.35, 0.93, S.lead), tr = axis(K, R, root, [Math.cos(a0) * out, Math.sin(a0) * out, 1], top + 0.25, step, S.bottle ? 0.05 : S.crook * (S.lead > 0.5 ? 0.28 : 0.45), () => [side[0] * 0.02 * lean, side[1] * 0.02 * lean, stems > 1 ? 0.03 : 0.10 * (1 + S.lead)], 0); tops.push(tr[tr.length - 1]!);
    const nl = Math.max(2, Math.round(S.limbs / stems * (0.5 + 0.5 * E.age))); for (let i = 0; i < nl; i++) { const f = (i + 0.7 * R.u()) / nl, h = mix(B * 0.92, top * 0.98, f ** 0.9), at = tr.reduce((m, j) => Math.abs(K.P[j]![2] - h) < Math.abs(K.P[m]![2] - h) ? j : m, tr[0]!), a = i * GOLD + ph + (R.u() - 0.5) * 0.7, t = sat((h - B) / C), an = mix(S.angle[0], S.angle[1], t) * (0.85 + 0.3 * R.u()), L = Math.max(step * 3, S.reach * wide(Math.min(1, t + 0.15), a) * (0.7 + 0.5 * R.u())); axis(K, R, at, [Math.sin(an) * Math.cos(a), Math.sin(an) * Math.sin(a), Math.cos(an)], S.stems ? Math.min(L, K.H * 0.3) : L, step, S.crook * 1.3, u => [0, 0, S.up * 0.16 * (0.3 + u)], 1); }
  }
  yield* colonising(K, marks, step, Math.min(0.9, K.R * 0.3) + K.R * 0.55, step * 2.1, S.up * 0.22, R, S.crook); soften(K, 2, S.crook); sag(K, S.sag * g, step); if (S.strands) hang(S, K, R); yield* thickening(K, S.tip * g ** 0.15, K.D / 2); yield* leaves(S, E, K, R, B); yield; deadwood(S, E, K, R, step);
}
export function colonise(K: Skel, marks: Vector3[], D: number, reach: number, kill: number, up: number, R: Rand, crook = 0): void { atOnce(colonising(K, marks, D, reach, kill, up, R, crook)); }
function* colonising(K: Skel, marks: Vector3[], D: number, reach: number, kill: number, up: number, R: Rand, crook: number): Generator<undefined, void> {
  if (!marks.length) return; const G = Math.max(kill * 1.5, reach / 6), n0 = marks.length, near = new Int32Array(n0).fill(-1), dist = new Float64Array(n0).fill(reach * reach), gone = new Uint8Array(n0), lo: Vector3 = [1e9, 1e9, 1e9], hi: Vector3 = [-1e9, -1e9, -1e9], X = new Float64Array(3 * n0); marks.forEach((m, i) => { for (let a = 0; a < 3; a++) { X[3 * i + a] = m[a]!; lo[a] = Math.min(lo[a]!, m[a]!); hi[a] = Math.max(hi[a]!, m[a]!); } });
  const N = [0, 1, 2].map(a => Math.floor((hi[a]! - lo[a]!) / G) + 1) as Vector3, cell = (i: number) => (Math.floor((X[3 * i + 2]! - lo[2]) / G) * N[1] + Math.floor((X[3 * i + 1]! - lo[1]) / G)) * N[0] + Math.floor((X[3 * i]! - lo[0]) / G), first = new Int32Array(N[0] * N[1] * N[2] + 1), list = new Int32Array(n0); for (let i = 0; i < n0; i++) first[cell(i) + 1]!++; for (let i = 1; i < first.length; i++) first[i]! += first[i - 1]!; const fill = first.slice(); for (let i = 0; i < n0; i++) list[fill[cell(i)]!++] = i; const q = Math.ceil(reach / G), k2 = kill * kill;
  const see = (n: number, rad: number) => { const p = K.P[n]!, a = Math.floor((p[0] - lo[0]) / G), b = Math.floor((p[1] - lo[1]) / G), c = Math.floor((p[2] - lo[2]) / G), x0 = Math.max(0, a - rad), x1 = Math.min(N[0] - 1, a + rad); if (x0 > x1) return; for (let z = Math.max(0, c - rad); z <= Math.min(N[2] - 1, c + rad); z++) for (let y = Math.max(0, b - rad); y <= Math.min(N[1] - 1, b + rad); y++) { const r = (z * N[1] + y) * N[0]; for (let j = first[r + x0]!; j < first[r + x1 + 1]!; j++) { const i = list[j]!; if (gone[i]) continue; const u = X[3 * i]! - p[0], v = X[3 * i + 1]! - p[1], w = X[3 * i + 2]! - p[2], d = u * u + v * v + w * w; if (d < dist[i]!) { dist[i] = d; near[i] = n; } if (d < k2) gone[i] = 1; } } };
  for (let i = 0; i < K.n; i++) if (K.ord[i]! > 0 || K.P[i]![2] > 0.5 * K.base) see(i, q); const bent = 0.2 + 0.6 * crook, wob = D * 6, stuck = new Set<number>(), pull = new Map<number, Vector3>(), last = new Map<number, Vector3>();
  for (let it = 0; it < 420; it++) { if (!(it & 3)) yield; if (stuck.size) { const cl = new Map<number, number>(); for (let i = 0; i < marks.length; i++) if (!gone[i] && stuck.has(near[i]!)) { const o = cl.get(near[i]!); if (o === undefined || dist[i]! < dist[o]!) cl.set(near[i]!, i); } for (const i of cl.values()) gone[i] = 1; stuck.clear(); } pull.clear(); let live = 0; for (let i = 0; i < marks.length; i++) { if (gone[i] || near[i]! < 0) continue; live++; const p = K.P[near[i]!]!, m = marks[i]!, d = unit(sub(m, p)), v = pull.get(near[i]!); if (v) { v[0] += d[0]; v[1] += d[1]; v[2] += d[2]; } else pull.set(near[i]!, d); } if (!live) break; const was = K.n;
    for (const [n, v] of pull) { const p = K.P[n]!, u = K.up[n]!, dir = u >= 0 ? unit(sub(p, K.P[u]!)) : [0, 0, 1] as Vector3, w = unit(v), q0 = p[0] / wob, q1 = p[1] / wob, q2 = p[2] / wob; let d = unit([w[0] + 0.45 * dir[0] + 0.12 * (R.u() - 0.5) + bent * noise(q0, q1, q2, 81), w[1] + 0.45 * dir[1] + 0.12 * (R.u() - 0.5) + bent * noise(q0, q1, q2, 82), w[2] + 0.45 * dir[2] + up + bent * noise(q0, q1, q2, 83)]); const l = last.get(n); if (l && dot(l, d) > 0.93) { stuck.add(n); continue; } last.set(n, d); const c = K.node(mad(p, d, D), n, Math.min(K.ord[n]! + (l || dot(dir, d) < 0.6 ? 1 : 0), 6)); void c; }
    for (let i = was; i < K.n; i++) see(i, Math.min(q, it < 4 ? q : 3)); if (K.n > 60000) break; }
}
function soften(K: Skel, times: number, crook: number): void { const kid = mainKid(K), k = 0.5 * (1 - 0.5 * crook); for (let q = 0; q < times; q++) { const P = K.P.map(p => p.slice() as Vector3); for (let i = 0; i < K.n; i++) { const u = K.up[i]!, c = kid[i]!; if (u < 0 || c < 0) continue; for (let a = 0; a < 3; a++) K.P[i]![a] = P[i]![a]! * (1 - k) + (P[u]![a]! + P[c]![a]!) * k / 2; } } }
export function mainKid(K: Skel): Int32Array { const n = K.n, w = new Float64Array(n).fill(1), kid = new Int32Array(n).fill(-1); if (K.r[0]) { for (let i = 0; i < n; i++) { const u = K.up[i]!; if (u >= 0 && (kid[u]! < 0 || K.r[i]! > K.r[kid[u]!]!)) kid[u] = i; } return kid; } for (let i = n - 1; i > 0; i--) if (K.up[i]! >= 0) w[K.up[i]!]! += w[i]!; for (let i = 0; i < n; i++) { const u = K.up[i]!; if (u >= 0 && (kid[u]! < 0 || w[i]! > w[kid[u]!]!)) kid[u] = i; } return kid; }
function sag(K: Skel, k: number, step: number): void { if (!k) return; const n = K.n, w = new Float64Array(n).fill(1), P = K.P.map(p => p.slice() as Vector3); for (let i = n - 1; i > 0; i--) if (K.up[i]! >= 0) w[K.up[i]!]! += w[i]!; const down = new Float64Array(n); for (let i = 1; i < n; i++) { const u = K.up[i]!; if (u < 0) continue; const d = sub(P[i]!, P[u]!), h = Math.hypot(d[0], d[1]), L = len(d), thin = 1 / (1 + w[i]! / 10) ** 2; down[i] = K.ord[i] ? down[u]! + k * step * (0.03 + 0.8 * thin) * h / L : 0; const a = Math.min(down[i]!, 1.35 + Math.atan2(d[2], h)), ax: Vector3 = h > 1e-6 ? [d[1] / h, -d[0] / h, 0] : [1, 0, 0]; K.P[i] = add(K.P[u]!, rot(d, ax, Math.max(0, a))); if (K.P[i]![2] < 0.25 && K.ord[i]) K.P[i]![2] = 0.25; } }
export function thicken(K: Skel, tip: number, foot: number): void { atOnce(thickening(K, tip, foot)); }
function* thickening(K: Skel, tip: number, foot: number): Generator<undefined, void> {
  const n = K.n, leaf = new Uint8Array(n).fill(1); for (let i = 1; i < n; i++) if (K.up[i]! >= 0) leaf[K.up[i]!] = 0; const run = (e: number): number => { const s = new Float64Array(n); let root = 0; for (let i = n - 1; i >= 0; i--) { const r = leaf[i] ? tip : s[i]! ** (1 / e) * 1.0018 + tip * 0.012; K.r[i] = r; const u = K.up[i]!; if (u >= 0) s[u]! += r ** e; else root = Math.max(root, r); } return root; };
  let a = 1.15, b = 4.5; for (let i = 0; i < 26; i++) { if (!(i & 3)) yield; const m = (a + b) / 2; if (run(m) > foot) a = m; else b = m; } const got = run((a + b) / 2), f = foot / got; if (f < 0.95 || f > 1.05) for (let i = 0; i < n; i++) K.r[i]! *= mix(1, f, sat(K.r[i]! / got)); 
}
function* leaves(S: Species, E: Place, K: Skel, R: Rand, B: number): Generator<undefined, void> {
  const far = new Int32Array(K.n); for (let i = K.n - 1; i > 0; i--) if (K.up[i]! >= 0) far[K.up[i]!] = Math.max(far[K.up[i]!]!, far[i]! + 1); const reach = S.strands ? 5 + Math.round(S.strands / 0.22) : 7, C = K.H - B, cand: { i: number; w: number }[] = [];
  for (let i = 1; i < K.n; i++) { if (far[i]! > reach || K.dead[i] || (S.strands && far[i]! > 6 && K.ord[i] !== 6)) continue; const p = K.P[i]!, t = sat((p[2] - B) / C), rad = Math.hypot(p[0], p[1]) / (K.R * Math.max(0.2, S.profile(t))); cand.push({ i, w: 0.25 + 0.75 * sat(Math.max(rad, t * 0.9)) }); }
  const area = leafArea(S), want = Math.round(S.lai * (1 - 0.28 * E.crowd) * Math.PI * K.R ** 2 / area * (0.35 + 0.65 * sat(E.age * 1.5))); if (!cand.length) return; const each = want / cand.length;
  let done = 0;
  for (const { i, w } of cand) { if (!(++done & 127)) yield; let k = Math.floor(each * w * 1.5 + R.u()); if (!far[i]) k = Math.max(1, k); for (let q = 0; q < Math.min(k, 24); q++) sprout(S, K, R, i, w, far[i] === 0 && q === 0); }
}
export const leafArea = (S: Species): number => { const f = S.leaf.shape === 'feather' ? 0.4 : S.leaf.shape === 'needle' ? 0.9 : S.leaf.shape === 'fan' ? 0.62 : 0.68, n = S.shoot.len / S.shoot.gap * (S.shoot.set === 'pairs' ? 2 : 1) * (1 + S.shoot.side * S.shoot.part * 0.7); return Math.max(1e-4, n * f * S.leaf.L * S.leaf.W); };
function sprout(S: Species, K: Skel, R: Rand, i: number, lit: number, tip: boolean): void { const u = Math.max(0, K.up[i]!), d = unit(sub(K.P[i]!, K.P[u]!)), [a, b] = basis(d), an = tip ? 0.15 * R.u() : 0.5 + 0.6 * R.u(), q = R.u() * TAU; let e = unit(mad(mad(scale(d, Math.cos(an)), a, Math.sin(an) * Math.cos(q)), b, Math.sin(an) * Math.sin(q))); e = unit([e[0], e[1], e[2] + (S.strands ? -0.8 : 0.22) - 0.5 * (S.shoot.hang ?? 0)]); const t = 0.88 + 0.24 * R.u(), y = R.u(), f = R.u() * (tip ? 1 : 1.6); K.at.push({ node: i, m: along(e, [0.15 * (R.u() - 0.5), 0.15 * (R.u() - 0.5), 1], mad(K.P[i]!, sub(K.P[u]!, K.P[i]!), f * 0.9), 0.8 + 0.4 * R.u()), kind: R.u() * 64 | 0, tint: [t * (0.94 + 0.14 * y), t, t * (1.06 - 0.12 * y)], lit }); }
function hang(S: Species, K: Skel, R: Rand): void { const n = K.n, kids = new Uint8Array(n); for (let i = 1; i < n; i++) if (K.up[i]! >= 0) kids[K.up[i]!] = 1; for (let i = 0; i < n; i++) { if (kids[i] || K.ord[i] === 0) continue; const p = K.P[i]!, L = Math.min(S.strands! * (0.45 + 0.75 * R.u()), Math.max(0.3, p[2] - 0.5 - 1.2 * R.u())), m = Math.max(3, Math.round(L / 0.22)), o = unit([p[0], p[1], 0.01]); let q = p, u = i, d: Vector3 = unit(sub(p, K.P[K.up[i]!]!)); const s = R.u() * 50; for (let k = 0; k < m; k++) { d = unit([d[0] * 0.72 + o[0] * 0.02 + 0.05 * noise(k * 0.4, s, 1, 3), d[1] * 0.72 + o[1] * 0.02 + 0.05 * noise(k * 0.4, s, 7, 3), d[2] * 0.72 - 0.34]); q = mad(q, d, L / m); u = K.node(q, u, 6); } } }
function deadwood(S: Species, E: Place, K: Skel, R: Rand, step: number): void { const n = Math.round((1.5 + 7 * E.crowd) * E.age * (S.hollow > 0.3 ? 1.4 : 1)), trunk: number[] = []; for (let i = 0; i < K.n; i++) if (K.ord[i] === 0 && K.P[i]![2] > 0.22 * K.H && K.P[i]![2] < K.base + 0.35 * (K.H - K.base)) trunk.push(i); for (let i = 0; i < n && trunk.length; i++) { const t = trunk[Math.floor(R.u() * trunk.length)]!, a = R.u() * TAU, an = 1.1 + 0.5 * R.u(), L = K.R * (0.12 + 0.35 * R.u() ** 2), d: Vector3 = [Math.sin(an) * Math.cos(a), Math.sin(an) * Math.sin(a), Math.cos(an)], ids = axis(K, R, t, d, L, step, S.crook * 2, () => [0, 0, -0.05], 3, true), r0 = Math.min(K.r[t]! * 0.4, 0.012 + 0.02 * L); ids.forEach((j, k) => { K.r[j] = r0 * (1 - 0.6 * k / ids.length); }); for (let q = 0; q < 3; q++) { const f = ids[Math.floor(R.u() * ids.length)]!, b = axis(K, R, f, unit([d[0] + R.u() - 0.5, d[1] + R.u() - 0.5, d[2] + R.u() - 0.7]), L * 0.35 * R.u() + step, step, 0.5, () => [0, 0, 0], 4, true); b.forEach((j, k) => { K.r[j] = r0 * 0.4 * (1 - 0.6 * k / b.length); }); } } }

function whorls(S: Species, E: Place, K: Skel, R: Rand): void {
  const w = S.whorl!, H = K.H, root = K.node([0, 0, -0.3], -1, 0), step = Math.max(0.08, w.gap / 2), lean = E.lean ?? 0, side = E.side ?? [0, 0, 0], tr = axis(K, R, root, [0.015 * (R.u() - 0.5), 0.015 * (R.u() - 0.5), 1], H + 0.3, step, S.crook, () => [0, 0, 0.12], 0), rT = (z: number) => K.D / 2 * (1 - 0.985 * sat(z / H)) ** 0.85; [root, ...tr].forEach(i => { K.r[i] = rT(K.P[i]![2]); });
  const live = K.base, area = leafArea(S), sh = S.shoot.len; let a = R.u() * TAU; void area; const lay = 0.105 / Math.max(0.4, w.side / 6);
  for (let k = 0; k < tr.length; k++) { const main = k % 2 === 0, z = K.P[tr[k]!]![2]; if (z < 0.05 * H || z > H - 0.12) continue; const t = (z - live) / (H - live), nb = main ? Math.round(w.n * (0.8 + 0.4 * R.u())) : Math.round(w.n * 0.5 * R.u()); a += GOLD;
    for (let b = 0; b < nb; b++) { const az = a + TAU * (b + 0.5 * (R.u() - 0.5)) / nb, dead = t < 0; if (dead && R.u() > 0.45 * smooth(-1.2, 0, t * (H - live) / 6) + 0.08) continue; const sun = 1 + 0.45 * lean * (Math.cos(az) * side[0] + Math.sin(az) * side[1]), full = K.R * S.profile(dead ? 0 : t) * sun * (main ? 1 : 0.62) * (0.72 + 0.5 * R.u()), L = Math.max(0.12, dead ? full * (0.15 + 0.6 * R.u()) : full), an = mix(1.57 + w.droop, 0.72, sat(t) ** 1.4) * (0.94 + 0.12 * R.u()), d: Vector3 = [Math.sin(an) * Math.cos(az), Math.sin(an) * Math.sin(az), Math.cos(an)];
      const r0 = Math.min(0.42 * K.r[tr[k]!]!, 0.004 + 0.0125 * L), ids = axis(K, R, tr[k]!, d, L, Math.max(0.1, L / 14), dead ? 0.5 : 0.18, u => [0, 0, dead ? -0.02 : (w.lift * (u - 0.35) * 0.16 - 0.03 * w.droop) * (1 - 0.5 * sat(t))], 1, dead), m = ids.length; ids.forEach((j, q) => { K.r[j] = r0 * (1 - 0.82 * (q + 1) / m); }); if (dead) { for (let q = 0; q < 3; q++) if (R.u() < 0.5) { const s = axis(K, R, ids[Math.floor(R.u() * m)]!, unit([d[0] + R.u() - 0.5, d[1] + R.u() - 0.5, -0.4 * R.u()]), L * 0.3 * R.u() + 0.1, 0.1, 0.4, () => [0, 0, -0.05], 3, true); s.forEach(j => { K.r[j] = r0 * 0.25; }); } continue; }
      const put = (i: number, dir: Vector3, s: number, lit: number) => { const p = K.P[i]!, c = 0.86 + 0.28 * R.u(); K.at.push({ node: i, m: along(dir, [0.2 * (R.u() - 0.5), 0.2 * (R.u() - 0.5), 1], p, s), kind: R.u() * 64 | 0, tint: [c, c, c], lit }); }, dirAt = (i: number) => unit(sub(K.P[i]!, K.P[K.up[i]!]!));
      const wd = unit([-d[1], d[0], 0]); let acc = 0; for (let q = 0; q < m; q++) { const f = (q + 1) / m, i = ids[q]!, di = dirAt(i); if (f > 0.9) put(i, di, 0.8 + 0.3 * R.u(), 1); acc += L / m; if (f < 0.12) continue; while (acc > lay) { acc -= lay; const sd = R.u() < 0.5 ? -1 : 1, l2 = L * 0.42 * Math.sin(Math.PI * Math.min(1, 0.18 + 0.8 * f)) * (0.6 + 0.6 * R.u()), e0 = unit(add(mad(scale(di, 0.62), wd, sd * 0.78), [0, 0, -0.10 - w.hang * 0.8 * R.u()])); if (l2 < sh * 0.9) { put(i, e0, (0.65 + 0.4 * R.u()) * (0.7 + 0.3 * f), f); continue; } const s = axis(K, R, i, e0, l2, 0.2, 0.2, () => [0, 0, -w.hang * 0.12], 2); s.forEach((j, x) => { K.r[j] = r0 * 0.3 * (1 - 0.7 * x / s.length); }); for (let x = 0; x < s.length; x++) { const dj = dirAt(s[x]!), o = unit(cross(dj, [0, 0, 1])); if (x === s.length - 1) put(s[x]!, dj, 0.9 + 0.2 * R.u(), f); for (const sg of [-1, 1]) if (R.u() < 0.92) put(s[x]!, unit(add(mad(scale(dj, 0.7), o, sg * 0.7), [0, 0, -0.08 - w.hang * R.u() * 0.9])), 0.62 + 0.4 * R.u(), f); } } }
    } }
  const top = tr[tr.length - 1]!; for (let i = 0; i < 6; i++) K.at.push({ node: top, m: along(i ? unit([Math.cos(i * 1.26) * 0.8, Math.sin(i * 1.26) * 0.8, 1]) : [0, 0, 1], [0, 1, 0.1], K.P[top]!, 0.9), kind: i, tint: [1, 1, 1], lit: 1 });
}
function palm(S: Species, E: Place, K: Skel, R: Rand): void { const a = R.u() * TAU, lean = 0.10 + 0.25 * R.u(), side = E.side ?? [0, 0, 0], tr = axis(K, R, K.node([0, 0, -0.2], -1, 0), [Math.cos(a) * lean, Math.sin(a) * lean, 1], K.H, 0.25, 0.10, t => [side[0] * 0.02, side[1] * 0.02, 0.05 * t + 0.02], 0); K.r[0] = K.D * 0.62; tr.forEach((i, k) => { const t = k / tr.length; K.r[i] = K.D / 2 * (1.25 - 0.3 * t) * (1 + 0.6 * Math.exp(-t * K.H / 0.5)); }); const top = tr[tr.length - 1]!, n = Math.round(S.limbs * (0.6 + 0.4 * E.age)), ax = unit(sub(K.P[top]!, K.P[K.up[top]!]!)), [b1, b2] = basis(ax); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, q = i * GOLD, old = t > 0.90, an = 0.22 + 1.75 * t ** 1.15 + (old ? 0.6 : 0) + 0.12 * (R.u() - 0.5), x = mad(scale(b1, Math.cos(q)), b2, Math.sin(q)), d = unit(mad(scale(ax, Math.cos(an)), x, Math.sin(an))), up = unit(mad(ax, d, -dot(ax, d))), c = 0.9 + 0.2 * R.u(); K.at.push({ node: top, m: along(d, dot(up, ax) < 0 ? scale(up, -1) : up, mad(K.P[top]!, ax, -0.35 * t), (0.86 + 0.25 * R.u()) * (0.55 + 0.45 * E.age) * (t < 0.1 ? 0.6 : 1)), kind: old ? 3 : Math.min(2, Math.floor(t * 3)), tint: [c, c, c], lit: 1 }); } }
function fork(S: Species, E: Place, K: Skel, R: Rand): void { const root = K.node([0, 0, -0.2], -1, 0), gens = Math.max(1, Math.round(S.limbs * E.age)), one = (from: number, d: Vector3, gen: number, r: number) => { const L = gen === 0 ? K.base + 0.2 : (K.H - K.base) / S.limbs * (0.75 + 0.7 * R.u()), ids = axis(K, R, from, d, L, 0.12, S.crook, () => [0, 0, 0.09 * (gen ? 1 : 0.5)], Math.min(gen, 5)); ids.forEach((j, q) => { K.r[j] = mix(r, r * 0.86, q / ids.length); }); const end = ids[ids.length - 1]!, dir = unit(sub(K.P[end]!, K.P[K.up[end]!]!)); if (gen >= gens || (gen > 1 && R.u() < 0.16)) { const c = 0.9 + 0.2 * R.u(); K.at.push({ node: end, m: along(dir, basis(dir)[0], K.P[end]!, 0.9 + 0.25 * R.u()), kind: 0, tint: [c, c, c], lit: 1 }); for (let q = ids.length - 2, k = 1; q >= 0 && k < 12; q -= 1, k++) { const i = ids[q]!, e = unit(sub(K.P[i]!, K.P[K.up[i]!]!)); K.at.push({ node: i, m: along(e, basis(e)[1], K.P[i]!, 0.95), kind: 8, tint: [1, 1, 1], lit: 0.5 }); } return; } const n = R.u() < 0.35 ? 3 : 2, a0 = R.u() * TAU, [x, y] = basis(dir); for (let k = 0; k < n; k++) { const a = a0 + TAU * k / n + 0.5 * (R.u() - 0.5), an = 0.65 + 0.45 * R.u(); one(end, unit(mad(mad(scale(dir, Math.cos(an)), x, Math.sin(an) * Math.cos(a)), y, Math.sin(an) * Math.sin(a))), gen + 1, r * 0.80); } }; K.r[root] = K.D / 2; one(root, [0.06 * R.u(), 0.06 * R.u(), 1], 0, K.D / 2); }
function column(S: Species, E: Place, K: Skel, R: Rand): void { const root = K.node([0, 0, -0.1], -1, 0), arm = (from: number, d: Vector3, L: number, r: number, turn: number, ord: number) => { const ids = axis(K, R, from, d, L, 0.09, 0.03, t => [0, 0, turn * smooth(0.02, 0.12, t) * 0.17], ord); ids.forEach((j, q) => { const t = q / (ids.length - 1); K.r[j] = r * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.3))) * Math.sqrt(Math.max(0.02, 1 - ((Math.max(t, 1 - 1.2 * r / L) - (1 - 1.2 * r / L)) / (1.2 * r / L)) ** 2)) * (ord ? smooth(-0.35, 0.10, t) : 1); }); return ids; }; K.r[root] = K.D * 0.40; const tr = arm(root, [0, 0, 1], K.H, K.D / 2, 0, 0), n = E.age > 0.55 ? Math.round(S.limbs * R.u() * 1.4 + 1) : 0; for (let i = 0; i < n; i++) { const f = 0.32 + 0.3 * R.u(), a = i * GOLD + R.u(); arm(tr[Math.floor(f * tr.length)]!, [Math.cos(a), Math.sin(a), 0.05], K.H * (0.22 + 0.33 * R.u()), K.D * 0.36, 1, 1); } }

function foot(S: Species, K: Skel, R: Rand): void {
  const r0 = K.D / 2; for (let i = 0, n = S.roots ?? 0; i < n; i++) { const a = TAU * (i + 0.6 * R.u()) / n, L = Math.min(5, K.D * (1.4 + 2.4 * R.u())), kr = r0 * (S.bottle ? 0.16 : 0.24) * (0.7 + 0.7 * R.u()), p: Vector3[] = [], r: number[] = []; let b = a; for (let k = 0; k <= 12; k++) { const t = k / 12, d = r0 * 0.70 + L * t; b += 0.20 * (R.u() - 0.5) * t; const q = kr * (0.86 * (1 - t) ** 1.25 + 0.05); p.push([Math.cos(b) * d, Math.sin(b) * d, q * 0.42 - (0.10 + 1.3 * t) * q - r0 * 0.05 * t * t * 4 + 0.30 * kr * Math.exp(-t * 7)]); r.push(q); } K.roots.push({ p, r }); K.toes.push({ a, k: kr / r0 }); }
  for (let i = 0, n = S.stilts ?? 0; i < n; i++) { const a = i * GOLD + 0.4 * R.u(), h = Math.min(K.base, S.H * (S.arch ?? 0.16)) * (0.35 + 0.9 * R.u()) + 0.3, d = h * (0.55 + 0.55 * R.u()) + 0.2, p: Vector3[] = [], r: number[] = [], q = 0.5 * (R.u() - 0.5), ax = K.P.reduce((m, c, j) => K.ord[j] === 0 && Math.abs(c[2] - h) < Math.abs(m[2] - h) ? c : m, K.P[0]!); for (let k = 0; k <= 14; k++) { const t = k / 14, x = d * Math.sin(t * 1.57) ** 0.8, z = h * (1 - t ** 1.9) - 0.35 * t; p.push([Math.cos(a + q * t) * x + ax[0] * (1 - t), Math.sin(a + q * t) * x + ax[1] * (1 - t), z]); r.push((0.016 + 0.02 * K.D * 4) * (1 - 0.35 * t)); } K.roots.push({ p, r }); if (R.u() < 0.6) { const m = p[7]!, b = a + 0.9 * (R.u() < 0.5 ? 1 : -1), g: Vector3[] = [], s: number[] = []; for (let k = 0; k <= 8; k++) { const t = k / 8; g.push([m[0] + Math.cos(b) * t * m[2] * 0.5, m[1] + Math.sin(b) * t * m[2] * 0.5, m[2] * (1 - t ** 1.8) - 0.3 * t]); s.push(0.013 + 0.012 * K.D * 4); } K.roots.push({ p: g, r: s }); } }
}
export interface WoodForm {
  fine?: Metres;
  cut?: Metres;
  cell?: Metres;
  P?: Vector3[];
  deadMat?: number;
  top?: Metres;
  holdsGirth?: boolean;
}
export type Skinned = (radiusM: Metres, at: { angleRad: number; heightM: Metres; tubeM: Metres; corner: number }) => Metres;
export function wood(
  S: Species,
  K: Skel,
  mat: number,
  level: number,
  o: WoodForm & { skin?: (turns: number, heightM: Metres) => number; depth?: Metres; skinned?: Skinned } = {},
  M = new Mesh(),
): Mesh {
  const P = o.P ?? K.P, kid = mainKid(K), start: number[] = [], per = o.cell ?? 1, cut = o.cut ?? [0, 0.006, 0.02, 0.05][level]!; for (let i = 0; i < K.n; i++) { const u = K.up[i]!; if (u < 0 || kid[u] !== i) start.push(i); }
  const ribs = S.form === 'column' ? 16 : 0, fl = S.flare ?? 1.1, lob = 5 + (S.H % 3 | 0);
  for (const s of start) { if ((K.r[s]! < cut || K.r[s]! < 0) && K.up[s]! >= 0) continue; let pts: Vector3[] = [], rad: number[] = []; const u = K.up[s]!; let dead = K.dead[s]!; if (u >= 0) { const d = unit(sub(P[s]!, P[u]!)); pts.push(mad(P[u]!, d, Math.min(K.r[u]! * 0.3, 0.3 * len(sub(P[s]!, P[u]!))))); rad.push(Math.min(K.r[u]! * 0.94, K.r[s]! * (ribs ? 0.8 : 1.75))); } for (let i = s; i >= 0; i = kid[i]!) { if (K.r[i]! < cut * 0.6 || K.r[i]! < 0) break; pts.push(P[i]!); rad.push(K.r[i]! * (i === s && u >= 0 && !ribs ? 1.12 : 1)); } if (pts.length < 2) continue;
    const r0 = Math.max(rad[0]!, rad[1]!), main = u < 0, thick = r0 > 0.05; if (level === 0 && thick) { [pts, rad] = finer(pts, rad, main && o.fine ? 6 : 2); } if (main && o.fine && o.top) { [pts, rad] = split(pts, rad, o.fine, o.top); } if (level > 0 && pts.length > 5) { const st = level === 1 ? 2 : 4, keep = (_: unknown, i: number, a: unknown[]) => i % st === 0 || i === a.length - 1; pts = pts.filter(keep); rad = rad.filter(keep); }
    const circ = TAU * r0, reps = Math.max(1, Math.round(circ / per)), sides = ribs ? [160, 48, 16, 8][level]! : main && o.fine ? Math.max(3, Math.min(900, Math.round(circ / o.fine))) : [Math.min(40, 5 + Math.round(r0 * 90)), Math.min(12, 4 + Math.round(r0 * 30)), 4, 3][level]!, relief = o.skin && thick && level === 0 && (o.fine ?? 0) > 0, top0 = pts[0]![2], near = Math.min(40, 5 + Math.round(r0 * 90)); if (level && !ribs && o.holdsGirth !== false) rad = girth(rad, near, sides);
    const vs = pts.map(p => p[2] - top0), arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)) / per); tube(M, pts, rad, sides, dead && o.deadMat !== undefined ? o.deadMat : mat, { reps, per, cap: ribs > 0 || !!K.dead[s], col: dead && u >= 0 ? [1.25, 1.2, 1.15] : [1, 1, 1], open: sat(0.35 + 0.65 * (1 - r0 / (K.D + 0.01))), bulge: main || relief || ribs ? (i, a, r, nn) => { let q = r; if (ribs) return r * (0.90 + 0.13 * Math.abs(Math.cos(a * ribs / 2)) ** 0.8); if (main) { const h = Math.max(0, pts[i]![2]) / K.D; q *= 1 + (fl - 1) * (Math.exp(-h * 2.6) * (1 + 0.45 * Math.cos(a * lob + 1.3 * Math.sin(a * 2 + 1))) + 0.05 * Math.exp(-h * 0.5) * Math.cos(a * 3 + 2)); const az = Math.atan2(nn[1], nn[0]), z = Math.max(0, pts[i]![2]); let toe = 0; for (const t of K.toes) { let e = Math.abs(az - t.a % TAU); e = Math.min(e % TAU, TAU - e % TAU); toe += t.k * (Math.exp(-((e / 0.24) ** 2)) * Math.exp(-h * 3.2) * 1.05 + Math.exp(-((e / 0.42) ** 2)) * Math.exp(-h * 1.1) * 0.22); if (S.planks) toe += S.planks * 1.5 * Math.exp(-((e / 0.075) ** 2)) * sat(1 - h / S.planks) ** 2; } q *= 1 + toe; if (S.folds) { const n = noise(nn[0] * 2.1 + 5, nn[1] * 2.1, z / K.D * 0.22, lob) + 0.5 * noise(nn[0] * 5.2, nn[1] * 5.2 + 3, z / K.D * 0.3, lob + 1); q *= 1 + S.folds * (0.55 * n - 0.55 * Math.exp(-((n / 0.30) ** 2)) * sat(h * 2)) * smooth(1.25, 0.9, z / Math.max(1, K.base)); } if (S.bottle) q *= 1 + S.bottle * Math.sin(Math.PI * sat(vs[i]! / (K.base * 1.1))) ** 0.8 - 0.30 * smooth(0.55, 1.15, z / K.base); } if (relief) q += (o.depth ?? 0) * (o.skin!(reps * a / TAU, arc[i]!) - 0.5) * smooth(0.03, 0.12, r); if (main && o.skinned) q = o.skinned(q, { angleRad: a, heightM: pts[i]![2], tubeM: r, corner: M.nv }); return q; } : undefined });
  }
  if (level < 3) for (const q of K.roots) { const [p, r] = level ? [q.p, q.r] : finer(q.p, q.r, 2); if (r[0]! < cut) continue; tube(M, p, level && o.holdsGirth !== false ? girth(r, 16, 5) : r, level ? 5 : 16, mat, { reps: Math.max(1, Math.round(TAU * r[0]! / per)), per, open: 0.5 }); } return M;
}
export function barkM2(K: Skel, thinnerThanM: Metres = Infinity): number {
  const kid = mainKid(K), sidesOf = (r: number) => Math.min(40, 5 + Math.round(r * 90)), thick = new Uint8Array(K.n);
  let sum = 0;
  for (let i = 1; i < K.n; i++) {
    const u = K.up[i]!, r = K.r[i]!;
    if (u < 0 || r <= 0) continue;
    const first = kid[u] !== i;
    thick[i] = Number(first ? r >= thinnerThanM : K.up[u]! < 0 || thick[u] && r >= 0.6 * thinnerThanM);
    if (thick[i]) continue;
    const from = first ? Math.min(K.r[u]! * 0.94, r * 1.75) : Math.max(r, K.r[u]!), to = first ? r * 1.12 : r;
    sum += around(sidesOf(Math.max(from, to))) * (from + to) * len(sub(K.P[i]!, K.P[u]!));
  }
  for (const { p, r } of K.roots) for (let i = 1; i < p.length; i++) if (r[0]! < thinnerThanM) sum += around(16) * (r[i]! + r[i - 1]!) * len(sub(p[i]!, p[i - 1]!));
  return sum;
}
const around = (sides: number) => sides * Math.sin(Math.PI / sides), girth = (radiiM: readonly Metres[], near: number, far: number): Metres[] => radiiM.map(r => r * around(near) / around(far));
function finer(p: Vector3[], r: number[], k: number): [Vector3[], number[]] { if (p.length < 3) return [p, r]; const q: Vector3[] = [], s: number[] = [], n = p.length; for (let i = 0; i < n - 1; i++) { const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(n - 1, i + 2)]!; for (let j = 0; j < k; j++) { const t = j / k, f = (z: number) => 0.5 * (2 * b[z]! + (c[z]! - a[z]!) * t + (2 * a[z]! - 5 * b[z]! + 4 * c[z]! - d[z]!) * t * t + (3 * b[z]! - a[z]! - 3 * c[z]! + d[z]!) * t * t * t); q.push([f(0), f(1), f(2)]); s.push(mix(r[i]!, r[i + 1]!, t)); } } q.push(p[n - 1]!); s.push(r[n - 1]!); return [q, s]; }
function split(p: Vector3[], r: number[], h: number, top: number): [Vector3[], number[]] { const q: Vector3[] = [], s: number[] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!, n = a[2] < top ? Math.max(1, Math.ceil(len(sub(b, a)) / h)) : 1; for (let j = 0; j < n; j++) { q.push(mad(a, sub(b, a), j / n)); s.push(mix(r[i]!, r[i + 1]!, j / n)); } } q.push(p[p.length - 1]!); s.push(r[r.length - 1]!); return [q, s]; }
export { UNIT };
