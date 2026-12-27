// The landforms: each a recipe of eruptions, falls, collapses and running water on a page of ground.
import { fbm, mix, n3, rnd, sat, smooth } from '../../planet-lava/fast.ts';
import { MAT, type Patch, cellOf, each, hAt, newPatch, refine } from '../page.ts';
import { REPOSE, area, ashfall, crater, lava, pond, resetIds, rivers } from '../grow.ts';

const u = (k: number, a: number, s: number) => rnd(k, a, s);
/** Country that is not volcanic: old hills cut by streams. */
export const country = (seed: number, amp = 1) => (x: number, y: number) => amp * (170 * fbm(x, y, seed, 9000, 7, 0.47, 20) + 700 * Math.max(0, fbm(x, y, seed + 9, 16000, 8, 0.5, 60)) * smooth(17000, 38000, Math.hypot(x, y)) + 60 * Math.max(0, fbm(x, y, seed + 5, 3500, 5, 0.5, 20)));
const softness = (p: Patch) => (q: number) => (p.mat[q] === MAT.lava || p.mat[q] === MAT.dome ? 0.45 : p.ash[q]! > 1 ? 3.5 : 1.6);
const age = (p: Patch, years: number) => { for (let q = 0; q < p.age.length; q++) p.age[q]! += years; };

// ---- stratovolcano: ash and lava in turns, water between
export interface Strato { seed: number; size: number; epochs: number; ash: number; reach: number; rest: number; wind: [number, number]; end: number; young: number; crater: number; base?: number; /** Stop at the 1024 page, for forms that go on from it. */ coarse?: boolean }
export function strato(o: Strato): Patch {
  resetIds(); const s = o.seed; let p = newPatch(512, o.size, country(s, o.base ?? 1)); rivers(p, 0.25, 10, { G: 0.6 });
  for (let e = 0; e < o.epochs; e++) {
     const late = e / o.epochs, r = u(e, 1, s);
    ashfall(p, 0, 0, o.ash * (0.6 + 0.8 * r), o.reach * (0.7 + 0.5 * late), o.wind);
    const k = 2 + (u(e, 2, s) * 3 | 0); for (let i = 0; i < k; i++) { const a = u(e * 9 + i, 3, s) * 6.283, far = u(e * 9 + i, 4, s) < 0.3 ? 0.12 * o.size * u(e * 9 + i, 5, s) : 0.022 * o.size; lava(p, { x: far * Math.cos(a), y: far * Math.sin(a), volume: 1.1e8 * Math.exp(1.5 * (u(e * 9 + i, 6, s) - 0.5)) * (o.size / 24000) ** 3, hold: 85 * (o.size / 24000) * (0.6 + 0.9 * u(e * 9 + i, 7, s)), pulses: 10 }); }
    age(p, o.rest * 1e5); rivers(p, o.rest, 5, { soft: softness(p), limit: q => (p.mat[q] === MAT.lava ? 1.0 : REPOSE), G: 0.8 });
  }
  p = refine(p, 1024); rivers(p, o.end * 0.7, 5, { soft: softness(p), limit: q => (p.mat[q] === MAT.lava ? 1.05 : REPOSE * 1.05), G: 0.7, mark: true }); age(p, o.end * 1e5);
  for (let i = 0; i < o.young; i++) { const a = u(i, 13, s) * 6.283; lava(p, { x: 420 * Math.cos(a), y: 420 * Math.sin(a), volume: 2.4e7 * (0.4 + 1.5 * u(i, 14, s)), hold: 60 + 40 * u(i, 15, s), pulses: 16 }); age(p, 60 + 250 * u(i, 16, s)); }
  if (!o.coarse) { p = refine(p, 2048); rivers(p, o.end * 0.3, 3, { soft: q => (p.mat[q] === MAT.lava ? 0.02 : p.ash[q]! > 1 ? 3.5 : 1.6), limit: q => (p.mat[q] === MAT.lava ? 1.3 : REPOSE * 1.1), G: 0.7, soften: 1 }); }
  ashfall(p, 0, 0, 14, 420, o.wind, MAT.scoria); crater(p, 0, 0, o.crater, o.crater * 0.62, { seed: s, wall: 0.95 });
  each(p, (x, y, q) => { const d = Math.hypot(x, y); p.tint[q] = Math.max(p.tint[q]!, smooth(900, 250, d) * sat(0.45 + 1.3 * fbm(x, y, 6, 500, 6, 0.6, 12))); }); return p;
}
void mix; void n3; void cellOf; void hAt; void area; void pond;

// ---- scoria cones: ballistic heaps at the angle of repose, with a crater; lava leaves at the foot and may carry part of the wall away
export interface Cone { x: number; y: number; w: number; years: number; breach?: number; wind?: [number, number] }
/** Fresh cone: height 0.18 and crater 0.40 of the base width (Wood 1980). Old ones are lowered afterwards by `rivers` with creep. */
export function cone(p: Patch, o: Cone, s: number): void {
  const H = 0.186 * o.w, rc = 0.2 * o.w, wind = o.wind ?? [6, 2], wa = Math.atan2(wind[1], wind[0]); let base = 1e9; for (let a = 0; a < 24; a++) base = Math.min(base, hAt(p, o.x + 0.5 * o.w * Math.cos(a * 0.262), o.y + 0.5 * o.w * Math.sin(a * 0.262)));
  each(p, (x, y, q) => { const X = x - o.x, Y = y - o.y, d0 = Math.hypot(X, Y); if (d0 > 1.3 * o.w) return; const a = Math.atan2(Y, X), d = d0 * (1 + 0.05 * n3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, s) + 0.02 * n3(Math.cos(a) * 5, Math.sin(a) * 5, s)), rim = H * (1 + 0.10 * Math.cos(a - wa) + 0.10 * n3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, s + 4)), out = rim - (d - rc) * REPOSE * 0.93, inn = rim - (rc - d) * 0.56, z = base + (d > rc ? out : Math.max(inn, rim - 0.36 * H * 1.9 + 0.1 * d)), k = 0.03 * o.w, br = o.breach === undefined ? 1 : smooth(0.24, 0.52, Math.abs(((a - o.breach + 9.4248) % 6.2832) - 3.14159) / (0.55 + 0.5 * rc / Math.max(d, 1))), zz = mix(Math.min(z, base + 0.05 * H), z, br);
    const g = p.h[q]!, m = smooth(-k, k, zz - g), top = zz > g - k ? g + Math.max(0, zz - g) + 0.25 * k * m * (1 - m) * 4 * 0.5 : g; if (top - g > 0.4) { const t = top - g; p.h[q] = top; p.ash[q] = t; if (t > 1.5 + 3 * fbm(x, y, s, 60, 5, 0.6, 2)) { p.mat[q] = MAT.scoria; p.id[q] = -1; p.age[q] = o.years; p.tint[q] = sat(smooth(1.6 * rc, 0.7 * rc, d) * 1.1 + 0.6 * fbm(x, y, s, 0.4 * o.w, 5, 0.6, 2)) * (br > 0.5 ? 1 : 1.3) * (o.years > 1000 ? 0.45 : 0.85); } } });
}
export interface Field { seed: number; size: number }
/** A young cone with its flow among older, softened ones. */
export function cinder(o: Field): Patch {
  resetIds(); const s = o.seed; let p = newPatch(768, o.size, (x, y) => 0.125 * (y + 0.3 * x) + 26 * Math.abs(n3(x / 900 + 0.4 * n3(y / 700, 1, s), y / 5200, s)) + 0.21 * country(s, 1)(x * 1.4, y * 1.4) + 8 * fbm(x, y, s, 420, 6, 0.55, 8)); rivers(p, 0.008, 4, {}); age(p, 3e4);
  for (const [x, y, v] of [[1300, 900, 2.5e7], [-900, 1500, 3e7]] as const) lava(p, { x, y, volume: v * 0.5, hold: 8, pulses: 14 }); each(p, (_, __, q) => { if (p.id[q]! > 0) p.age[q] = 9000; });
  cone(p, { x: 1550, y: 1150, w: 760, years: 6e4 }, s + 1); cone(p, { x: -1350, y: 1650, w: 980, years: 4e4 }, s + 2); cone(p, { x: -2050, y: 500, w: 560, years: 9e4 }, s + 6); rivers(p, 0.012, 5, { creep: 26000, soft: softness(p) });
  p = refine(p, 1536); cone(p, { x: 0, y: 200, w: 900, years: 60, breach: -1.75 }, s + 3); const b = { x: -40, y: -90 }; lava(p, { ...b, volume: 0.7e7, hold: 4.2, pulses: 34 }); lava(p, { x: -60, y: -160, volume: 0.35e7, hold: 6, pulses: 24 }); age(p, 120); ashfall(p, 0, 200, 5, 260, [5, 3], MAT.ash);
  each(p, (x, y, q) => { if (p.id[q]! >= 0 && p.age[q]! < 200) p.ash[q] = 0; void x; void y; }); return refine(p, 2048);
}

// ---- caldera: the roof of an emptied chamber drops along a ring, walls slump back, the outflow fills the valleys around
export interface Collapse { x: number; y: number; r: number; drop: number; seed: number; ell?: number; turn?: number; scallop?: number; floor?: number }
export function collapse(p: Patch, o: Collapse): (x: number, y: number) => number {
  const s = o.seed, e = o.ell ?? 1.15, ca = Math.cos(o.turn ?? 0.6), sa = Math.sin(o.turn ?? 0.6), k = o.scallop ?? 0.16, rad = (x: number, y: number) => { const X = x - o.x, Y = y - o.y, a = (X * ca + Y * sa) / e, b = (-X * sa + Y * ca) * e, d = Math.hypot(a, b), t = Math.atan2(b, a), w = 1 + k * (0.7 * n3(Math.cos(t) * 1.6, Math.sin(t) * 1.6, s) - 0.55 * Math.abs(n3(Math.cos(t) * 3.4, Math.sin(t) * 3.4, s + 3)) + 0.12 * n3(Math.cos(t) * 11, Math.sin(t) * 11, s + 5)); return d / (o.r * w); };
  let m = 0, c = 0; each(p, (x, y, q) => { if (rad(x, y) < 0.95) { m += p.h[q]!; c++; } }); const mean = m / c;
  each(p, (x, y, q) => { const d = rad(x, y); if (d > 1.12) return; const h = p.h[q]!, floor = mean - o.drop + 0.10 * (h - mean) + 0.05 * o.drop * fbm(x, y, s, o.r * 0.5, 6, 0.5, p.size / p.n), wall = floor + Math.max(0, (d - 0.80) * o.r) * mix(0.35, 1.15, smooth(0.82, 1.0, d)); if (wall < h) { p.h[q] = wall; const fl = d < 0.84; p.mat[q] = fl ? o.floor ?? MAT.gravel : MAT.tuff; p.id[q] = fl && o.floor === MAT.lava ? 1200 + s : -1; p.ash[q] = 0; p.age[q] = 0; p.thick[q] = 3; } }); return rad;
}
/** Ash flows pond: they raise valley floors toward a gently sloping top, thinning away from the vent (Smith 1960 sheet form). */
export function ignimbrite(p: Patch, x0: number, y0: number, t0: number, L: number, skip: (x: number, y: number) => boolean): void {
  const n = p.n, c = p.size / n, R = Math.max(2, Math.round(1100 / c)), S = new Float64Array((n + 1) * (n + 1)); for (let j = 0; j < n; j++) { let r = 0; for (let i = 0; i < n; i++) { r += p.h[j * n + i]!; S[(j + 1) * (n + 1) + i + 1] = S[j * (n + 1) + i + 1]! + r; } }
  each(p, (x, y, q) => { if (skip(x, y)) return; const i = q % n, j = (q / n) | 0, i0 = Math.max(0, i - R), i1 = Math.min(n, i + R + 1), j0 = Math.max(0, j - R), j1 = Math.min(n, j + R + 1), m = (S[j1 * (n + 1) + i1]! - S[j0 * (n + 1) + i1]! - S[j1 * (n + 1) + i0]! + S[j0 * (n + 1) + i0]!) / ((i1 - i0) * (j1 - j0)), d = Math.hypot(x - x0, y - y0), T = t0 * Math.exp(-d / L), top = m - 0.32 * T + T, v = top - p.h[q]!; const t = Math.max(0.12 * T, v > 0 ? Math.min(v * 0.8, 2.2 * T) : 0); if (t > 1) { p.h[q]! += t; p.ash[q]! += t; if (t > 5 + 6 * fbm(x, y, 3, 700, 5, 0.6, c)) { p.mat[q] = MAT.pumice; p.id[q] = -1; p.age[q] = 0; } } });
}
export function lakeCaldera(o: Strato & { r: number; drop: number; years: number }): Patch {
  let p = strato({ ...o, young: 0, end: 0.02, crater: 60, coarse: true }), s = o.seed; const rad = collapse(p, { x: 0, y: 0, r: o.r, drop: o.drop, seed: s }); ignimbrite(p, 0, 0, 95, 5200, (x, y) => rad(x, y) < 1.02);
  rivers(p, 0.03, 6, { soft: q => (p.mat[q] === MAT.pumice ? 7 : p.mat[q] === MAT.tuff ? 2.5 : 1.2), limit: q => (p.mat[q] === MAT.tuff ? 0.95 : REPOSE), G: 0.7, silt: 0 }); let lo = 1e9; each(p, (x, y, q) => { const d = rad(x, y); if (d > 0.98 && d < 1.06) lo = Math.min(lo, p.h[q]!); }); let fl = 0, c = 0; each(p, (x, y, q) => { if (rad(x, y) < 0.7) { fl += p.h[q]!; c++; } }); fl /= c; const level = mix(fl, lo, 0.56);
  p = refine(p, 2048); lava(p, { x: -0.42 * o.r, y: 0.2 * o.r, volume: 3e7, hold: 90, pulses: 14 }); const isl = level - hAt(p, -0.42 * o.r, 0.2 * o.r); void isl; each(p, (x, y, q) => { const d = Math.hypot(x + 0.42 * o.r, y - 0.2 * o.r), z = level + 30 - Math.max(0, d - 420) * 0.42; if (z > p.h[q]!) { p.h[q] = mix(p.h[q]!, z, 0.97); p.mat[q] = MAT.lava; p.id[q] = 900; p.thick[q] = 12; } }); cone(p, { x: -0.42 * o.r, y: 0.2 * o.r, w: 900, years: 5000 }, s + 9);
  age(p, o.years); rivers(p, 0.004, 3, { soft: () => 2, limit: q => (p.mat[q] === MAT.tuff ? 1.15 : REPOSE * 1.1), silt: 0 }); pond(p, 0.3 * o.r, -0.2 * o.r, o.r * 1.6, level); return p;
}

// ---- sector collapse with hummocks, and a dome in the scar
export function helens(o: Strato & { dir: number }): Patch {
  let p = strato({ ...o, young: 2, coarse: true }), s = o.seed; const ux = Math.cos(o.dir), uy = Math.sin(o.dir), top = hAt(p, -260 * ux, -260 * uy); let gone = 0; const c2 = (p.size / p.n) ** 2;
  each(p, (x, y, q) => { const a = x * ux + y * uy + 350, b = -x * uy + y * ux, w = 900 * (1 + 0.16 * n3(a / 900, 1, s) + 0.1 * n3(a / 260, 2, s)) + 0.16 * Math.max(0, a), z = top - 760 - 0.17 * Math.max(0, a) + 90 * (b / w) ** 2 + 26 * fbm(x, y, s, 420, 5, 0.55, 20), side = Math.hypot(Math.min(0, a - 900) / 1150, b / w), wall = z + Math.max(0, side - 0.72) * w * 1.7; if (a > -400 && wall < p.h[q]! && a < 4600) { gone += (p.h[q]! - wall) * c2; p.h[q] = wall; p.mat[q] = side > 0.74 ? MAT.tuff : MAT.gravel; p.id[q] = -1; p.ash[q] = 0; p.age[q] = 0; p.thick[q] = 0; } });
  // the slid mass: drains into the lowest ground ahead, thinning with distance, with hummocks that shrink outward (Glicken 1996)
  const n = p.n, w = new Float32Array(n * n); let sum = 0; each(p, (x, y, q) => { const a = x * ux + y * uy, b = -x * uy + y * ux; if (a < 3400) return; const sp = 1500 + 0.34 * (a - 3000), low = smooth(150, -110, p.h[q]! - (hAt(p, 0.42 * o.size * ux, 0.42 * o.size * uy) + 0.02 * (0.42 * o.size - a))); w[q] = Math.exp(-((b / sp) ** 4)) * smooth(3400, 4600, a) * smooth(11300, 8500, a + 700 * fbm(x, y, s, 1500, 4, 0.5, 20)) * (0.25 + low); sum += w[q]!; }); const k = gone * 0.55 / (sum * c2); 
  p = refine(p, 2048); const wat = (x: number, y: number) => { const c = p.size / n, i = Math.round((x + p.size / 2) / c - 0.5), j = Math.round((y + p.size / 2) / c - 0.5); return w[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!; };
  each(p, (x, y, q) => { const a = x * ux + y * uy, v = wat(x, y) * 0.5 + 0.25 * (wat(x + 30, y) + wat(x, y + 30)); if (v < 0.02) return; let h = 0.72 * k * v; for (const [S, amp] of [[420, 1], [210, 0.75], [105, 0.5]] as const) { const S2 = S * mix(1.25, 0.6, sat((a - 3400) / 8000)), i = Math.floor(x / S2), j = Math.floor(y / S2); for (let J = -1; J <= 1; J++) for (let I = -1; I <= 1; I++) { if (rnd(i + I, j + J, S) > 0.42) continue; const X = x - (i + I + rnd(i + I, j + J, S + 1)) * S2, Y = y - (j + J + rnd(i + I, j + J, S + 2)) * S2, r = S2 * (0.22 + 0.33 * rnd(i + I, j + J, S + 3)), d = Math.hypot(X * (1 + 0.3 * rnd(i + I, 9, S)), Y) / r; if (d < 1) h += amp * 0.34 * r * (1 - d) ** 0.8 * smooth(0, 0.35, v) * (1.1 - 0.4 * d); } } p.h[q]! += h; p.mat[q] = MAT.gravel; p.id[q] = -1; p.ash[q] = 0; p.age[q] = 0; p.tint[q] = 0.35 * sat(fbm(x, y, 8, 500, 5, 0.6, 12)); });
  rivers(p, 0.004, 3, { soft: q => (p.mat[q] === MAT.gravel || p.mat[q] === MAT.pumice ? 9 : 0.4), limit: q => (p.mat[q] === MAT.tuff ? 1.3 : REPOSE * 1.1), G: 0.8, silt: 0.15 }); age(p, 8);
  lavaDome(p, { x: 250 * ux, y: 250 * uy, r: 430, lobes: 9, seed: s }); ashfall(p, 1500 * ux, 1500 * uy, 1.1, 2600, [4, 6], MAT.pumice, 0.4); return p;
}
export interface Dome { x: number; y: number; r: number; lobes: number; seed: number; spine?: number }
/** Stiff lava piled over its vent in short lobes; the sides break into a skirt of blocks at the angle of repose. Diameter 2.6 r, height about 0.6 r. */
export function lavaDome(p: Patch, o: Dome): void {
  const s = o.seed, h0 = Float32Array.from(p.h), c = p.size / p.n, L: { x: number; y: number; r: number; t: number; e: number }[] = []; for (let i = 0; i < o.lobes; i++) { const a = u(i, 1, s) * 6.283, d = o.r * 0.42 * Math.sqrt(u(i, 2, s)); L.push({ x: o.x + d * Math.cos(a), y: o.y + d * Math.sin(a), r: o.r * (0.42 + 0.28 * u(i, 3, s)), t: o.r * (0.055 + 0.04 * u(i, 4, s)), e: a }); }
  const base = hAt(p, o.x, o.y); each(p, (x, y, q) => { if (Math.hypot(x - o.x, y - o.y) > 2.2 * o.r) return; let z = base, own = -1; for (let i = 0; i < L.length; i++) { const l = L[i]!, X = x - l.x, Y = y - l.y, a = Math.atan2(Y, X), d = Math.hypot(X, Y) / (l.r * (1 + 0.16 * n3(Math.cos(a) * 1.7, Math.sin(a) * 1.7, i + s) + 0.10 * n3(Math.cos(a) * 5, Math.sin(a) * 5, i + s) + 0.06 * fbm(x, y, i, o.r * 0.15, 4, 0.6, c))); if (d < 1) { z += l.t * Math.min(1, 3.2 * (1 - d)) ** 0.6 * (1 - 0.25 * d * d) * (1 + 0.05 * Math.sin(d * l.r / (0.05 * o.r) + 3 * n3(x / (o.r * 0.3), y / (o.r * 0.3), i))); own = i; } } const d = Math.hypot(x - o.x, y - o.y), tal = base + (0.93 * o.r - d) * REPOSE + 0.05 * o.r * n3(x / (0.35 * o.r), y / (0.35 * o.r), s) + 0.02 * o.r * fbm(x, y, s, o.r * 0.12, 4, 0.6, c), sk = Math.min(tal, base + 0.40 * o.r), v = Math.max(own < 0 ? -1e9 : Math.max(z, sk * 0.0 + z), sk); if (v > h0[q]! + 0.5) { p.h[q] = v; p.mat[q] = own >= 0 && z >= sk ? MAT.dome : MAT.gravel; p.id[q] = 700 + own; p.thick[q] = v - h0[q]!; p.ash[q] = 0; p.age[q] = 3; p.tint[q] = 0.75 * sat(fbm(x, y, 3, o.r * 0.5, 5, 0.6, c) + 0.1); p.dx[q] = own < 0 ? 0 : Math.cos(L[own]!.e); p.dy[q] = own < 0 ? 1 : Math.sin(L[own]!.e); } });
  if (o.spine) { const w = o.r * 0.17; each(p, (x, y, q) => { const X = x - o.x, Y = y - o.y, d = (Math.abs(X / 1.5) ** 3 + Math.abs(Y) ** 3) ** (1 / 3) / (w * (1 + 0.14 * n3(X / w, Y / w, s))); if (d < 1) { p.h[q]! += o.spine! * o.r * Math.min(1, 7 * (1 - d)) * (0.75 + 0.35 * X / w * 0.6 + 0.06 * n3(X / w * 3, Y / w * 3, s)); p.mat[q] = MAT.dome; p.tint[q] = 0.15; } }); }
}

// ---- shield: thousands of thin runny flows from a summit and two rift zones; the profile is their sum, the last fifty are drawn one by one
export interface Shield { seed: number; size: number; H: number; R: number; rift: number; flows: number; g: number }
export function shield(o: Shield): Patch {
  resetIds(); const s = o.seed, cr = Math.cos(o.rift), sr = Math.sin(o.rift), k = o.size / 60000, line = (x: number, y: number) => { const a = x * cr + y * sr, b = -x * sr + y * cr + 0.05 * o.R * n3(a / (0.3 * o.R), 3, s) - 0.16 * Math.abs(a) * smooth(0, o.R, Math.abs(a)); return Math.hypot(b, Math.max(0, Math.abs(a) - 0.62 * o.R) * 1.0 + 0.30 * Math.abs(a) * 0.9); };
  // convex top, slopes 4 to 8 degrees on the flanks, 2 to 3 at the foot
  let p = newPatch(768, o.size, (x, y) => { const d = line(x, y) / o.R * (1 + 0.10 * fbm(x, y, s, 0.4 * o.R, 4, 0.5, 100)), z = o.H * (1 - Math.tanh(1.55 * d) ** 1.25); return z + country(s, 0.35)(x, y) * smooth(0.5, 1.2, d) + 9 * k * fbm(x, y, s, 2600 * k, 6, 0.55, 80); }); age(p, 4000); each(p, (x, y, q) => { const d = line(x, y) / o.R + 0.12 * fbm(x, y, s, 0.2 * o.R, 6, 0.6, 100); if (d < 1.02) { p.mat[q] = MAT.lava; p.id[q] = 1000 + Math.floor(6 * (n3(x / (0.1 * o.R), y / (0.1 * o.R), s) + 1)); p.thick[q] = 5; p.age[q] = 2500 + 9000 * Math.max(0, d); } });
  for (let i = 0; i < o.flows; i++) { const t = i / o.flows, along = (u(i, 1, s) < 0.35 ? 0.05 : 0.62 * Math.sqrt(u(i, 2, s))) * o.R * (u(i, 3, s) < 0.55 ? 1 : -1), off = (u(i, 4, s) - 0.5) * 0.05 * o.R, b = off + 0.16 * Math.abs(along) * smooth(0, o.R, Math.abs(along)) - 0.05 * o.R * n3(along / (0.3 * o.R), 3, s), x = along * cr - b * sr, y = along * sr + b * cr, l = (400 + 1500 * u(i, 5, s)) * k; lava(p, { x, y, volume: 9e7 * k ** 3 * Math.exp(2.2 * (u(i, 6, s) - 0.4)), hold: 9 * k * (0.7 + 0.7 * u(i, 7, s)), line: [l * cr, l * sr], pulses: 7 }); const yr = 4000 * (1 - t) ** 2.2 + 20; for (let q = 0; q < p.id.length; q++) if (p.age[q] === 0) p.age[q] = yr; }
  // summit caldera in two nested drops, pit craters down the rifts, small cones on them
  p = refine(p, 1536); collapse(p, { x: 0, y: 0, r: 0.052 * o.R * 1.35, drop: 190 * k, seed: s, ell: 1.35, turn: o.rift, scallop: 0.2, floor: MAT.lava }); collapse(p, { x: 0.02 * o.R * cr, y: 0.02 * o.R * sr, r: 0.03 * o.R, drop: 130 * k, seed: s + 1, ell: 1.1, scallop: 0.12, floor: MAT.lava });
  for (let i = 0; i < 9; i++) { const a = (0.09 + 0.035 * i * (0.8 + 0.4 * u(i, 21, s))) * o.R * (i % 3 === 2 ? -1 : 1), b = 0.16 * Math.abs(a) * smooth(0, o.R, Math.abs(a)) - 0.05 * o.R * n3(a / (0.3 * o.R), 3, s); crater(p, a * cr - b * sr, a * sr + b * cr, (120 + 260 * u(i, 22, s) ** 2) * k, (70 + 90 * u(i, 23, s)) * k, { seed: s + i, wall: 1.6, flat: 0.7, wav: 0.05 }); }
  // a pool of new lava on the caldera floor
  lava(p, { x: 0.02 * o.R * cr, y: 0.02 * o.R * sr, volume: 5e7 * k ** 3, hold: 5 * k, pulses: 12 }); each(p, (_, __, q) => { if (p.age[q] === 0) p.age[q] = 15; });
  for (let i = 0; i < 16; i++) { const a = (0.12 + 0.5 * u(i, 31, s)) * o.R * (u(i, 32, s) < 0.5 ? 1 : -1), b = 0.16 * Math.abs(a) * smooth(0, o.R, Math.abs(a)) + (u(i, 33, s) - 0.5) * 0.05 * o.R; cone(p, { x: a * cr - b * sr, y: a * sr + b * cr, w: (420 + 620 * u(i, 34, s) ** 2) * Math.max(1, k), years: 300 + 4000 * u(i, 35, s) }, s + 40 + i); } return refine(p, 2048);
}

// ---- maar: a hole blasted through flat ground by steam, with a low ring of debris; often a lake
export function maar(o: { seed: number; size: number; r: number }): Patch {
  resetIds(); const s = o.seed; let p = newPatch(1024, o.size, (x, y) => 0.45 * country(s, 1)(x, y) + 4 * fbm(x, y, s, 500, 5, 0.5, 8)); rivers(p, 0.03, 6, { G: 0.7 });
  const M = [{ x: 0, y: 0, r: o.r }, { x: -2.7 * o.r, y: 1.9 * o.r, r: 0.55 * o.r }, { x: 2.6 * o.r, y: 2.3 * o.r, r: 0.42 * o.r }], one = (m: typeof M[0], i: number) => { // rim 0.04 to 0.1 of the diameter high, outside slope 3 to 10 degrees, wall 30 to 45
    const base: number[] = []; for (let a = 0; a < 32; a++) base.push(hAt(p, m.x + m.r * Math.cos(a * 0.196), m.y + m.r * Math.sin(a * 0.196))); const mean = base.reduce((a, b) => a + b) / 32, dep = 0.30 * m.r; each(p, (x, y, q) => { const X = x - m.x, Y = y - m.y, a = Math.atan2(Y, X), d = Math.hypot(X, Y) / (m.r * (1 + 0.07 * n3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, s + i) + 0.025 * n3(Math.cos(a) * 6, Math.sin(a) * 6, s + i))); if (d > 3.2) return; const g = p.h[q]!, rim = 0.09 * m.r * (1 + 0.35 * Math.cos(a - 0.5)); if (d > 1) { const t = rim * Math.exp(-(d - 1) / 0.42); p.h[q] = mix(g, mean, 0.3 * Math.exp(-(d - 1) / 0.3)) + t; p.ash[q] = 0; if (t > 4) { p.mat[q] = MAT.tuff; p.age[q] = 9000 * (i + 1); } } else { const w = mix(g, mean, 0.3) + rim, z = w - Math.min(dep * 1.25, (1 - d) * m.r * mix(1.05, 0.55, sat((1 - d) * 3))) ; p.h[q] = z; p.mat[q] = MAT.tuff; p.age[q] = 9000 * (i + 1); } }); };
  [2, 1, 0].forEach(i => { one(M[i]!, i); }); p = refine(p, 2048); rivers(p, 0.004, 3, { soft: () => 2.5, limit: 0.8, silt: 0 }); for (const m of M.slice(0, 2)) { const c = hAt(p, m.x, m.y); let lo = 1e9; for (let a = 0; a < 64; a++) lo = Math.min(lo, hAt(p, m.x + m.r * 1.02 * Math.cos(a * 0.098), m.y + m.r * 1.02 * Math.sin(a * 0.098))); pond(p, m.x, m.y, m.r * 1.3, mix(c, lo, 0.62)); } return p;
}
