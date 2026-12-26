// Whole worlds of molten rock and sulphur: Io, a tide-locked magma world, a young planet after a giant impact. The maps of the old picture maker (planet-lava/scene-globe.ts,
// bake), asked place by place: `px` is what one of its map's cells was, the width of a sample over the world's radius. The law of every place is its text, word for word.
import { fbm, mix, n3, rnd, ridge, sat, smooth } from './fast.ts';

export type WorldKind = 'io' | 'magma' | 'young';
export interface Patera { d: number[]; r: number; T: number; kind: number; seed: number; big: number }
/** What the law reads: the vents and mountains near by, and on a world locked to a wide star its way and the warmth by the star's height. */
export interface LavaGlobe { kind: WorldKind; seed: number; pats: Patera[]; mounts: Patera[]; axis: number[]; Tn: Float32Array }
/** Io's vents: 420 paterae, log-normal sizes about 40 km across; about 1 in 6 is hot now. The first ones are named types: Pele, Loki, Prometheus, Tvashtar. */
export function vents(seed: number, /** The four named ones lie anywhere too. */ anywhere = false): { pats: Patera[]; mounts: Patera[] } {
  const u = (k: number, a: number) => rnd(k, a, seed), dir = (k: number, a: number) => { const z = 2 * u(k, a) - 1, p = 6.283 * u(k, a + 1), r = Math.sqrt(1 - z * z); return [r * Math.cos(p), r * Math.sin(p), z]; }, at = (la: number, lo: number) => { const a = la / 57.296, b = lo / 57.296; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
  const pats: Patera[] = [{ d: at(-18, 10), r: 24e3, T: 1500, kind: 1, seed: 1, big: 600e3 }, { d: at(12, -42), r: 101e3, T: 700, kind: 2, seed: 2, big: 0 }, { d: at(-3, 42), r: 26e3, T: 1100, kind: 3, seed: 3, big: 130e3 }, { d: at(52, 36), r: 45e3, T: 1450, kind: 1, seed: 4, big: 420e3 }];
  if (anywhere) pats.forEach((p, k) => { p.d = dir(k + 1200, 1); });
  for (let k = 4; k < 420; k++) { const r = Math.min(85e3, 19e3 * Math.exp(0.55 * Math.sqrt(-2 * Math.log(1 - u(k, 3))) * Math.cos(6.283 * u(k, 4)))), t = u(k, 5); pats.push({ d: dir(k, 1), r, T: t < 0.07 ? 1250 : t < 0.2 ? 700 : 260, kind: u(k, 6) < 0.16 ? 3 : u(k, 6) < 0.24 ? 1 : 0, seed: k * 17, big: u(k, 6) < 0.24 ? r * (2.2 + 4 * u(k, 7)) : 0 }); }
  const mounts: Patera[] = []; for (let k = 0; k < 115; k++) mounts.push({ d: dir(k + 900, 1), r: (35 + 90 * u(k, 21)) * 1e3, T: 0, kind: 0, seed: k, big: 2500 + 11000 * u(k, 22) ** 1.6 }); return { pats, mounts };
}
/** Swirled coordinates: slow, wide overturning folds the pattern (OURS: three warps in place of a flow solve). */
const sw = [0, 0, 0]; function swirl(d: number[], amp: number, f: number, s: number): number[] { let x = d[0]!, y = d[1]!, z = d[2]!, a = amp, q = f; for (let k = 0; k < 4; k++) { const u = n3(x * q + s, y * q, z * q + k), v = n3(x * q, y * q + s + 5, z * q + k), w = n3(x * q + 9, y * q, z * q + s + k); x += a * u; y += a * v; z += a * w; a *= 0.62; q *= 1.7; } sw[0] = x; sw[1] = y; sw[2] = z; return sw; }
/** Share of a wide star's light reaching ground whose zenith is mu away from it (uniform disc of angular radius s). */
export function wide(mu: number, s: number): number { if (s < 0.02) return Math.max(0, mu); let e = 0, w = 0; const c = Math.acos(Math.max(-1, Math.min(1, mu))); for (let k = 0; k < 12; k++) { const x = -1 + (k + 0.5) / 6, q = Math.sqrt(1 - x * x); e += q * Math.max(0, Math.cos(c + x * s)); w += q; } return e / w; }
/** Size, m, and what the old views gave each: the star's radius over its distance, the way to it on a locked world, warmth right under it. */
export const LAVA_WORLDS: Record<WorldKind, { radiusM: number; sunR: number; axis: number[]; warmth: number; dims: number; star: { T: number; flux: number; radius: number } }> = {
  io: { radiusM: 1.8216e6, sunR: 0.001, axis: [1, 0, 0], warmth: 2850, dims: 0, star: { T: 5772, flux: 50.3, radius: 0.00089 } },
  magma: { radiusM: 9.6e6, sunR: 0.42, axis: [1, 0, 0], warmth: 2850, dims: 0.72, star: { T: 4600, flux: 3.98e6, radius: 0.42 } },
  young: { radiusM: 6.4e6, sunR: 0.001, axis: [0.55, -0.75, 0.35].map(x => x / Math.hypot(0.55, -0.75, 0.35)), warmth: 2850, dims: 0.86, star: { T: 5400, flux: 950, radius: 0.00444 } },
};
const known = new Map<WorldKind, LavaGlobe>();
export function lavaGlobe(kind: WorldKind): LavaGlobe {
  let g = known.get(kind);
  if (!g) {
    const { pats, mounts } = vents(11), w = LAVA_WORLDS[kind], n = 512, Tn = new Float32Array(n);
    for (let i = 0; i < n; i++) Tn[i] = (w.warmth ** 4 * wide(-1 + 2 * i / (n - 1), w.sunR) / wide(1, w.sunR) + 180 ** 4) ** 0.25;                         // local balance under a wide star
    known.set(kind, g = { kind, seed: 4, pats: kind === 'io' ? pats : [], mounts: kind === 'io' ? mounts : [], axis: w.axis, Tn });
  }
  return g;
}
const grown = new Map<string, LavaGlobe>();
/** The same laws for a world that a seed made: its vents and mountains where the seed puts them; on a locked one the warmth that its own star gives. */
export function grownGlobe(kind: 'io' | 'magma', seed: number, star: { T: number; radius: number }, axis = [1, 0, 0]): LavaGlobe {
  const key = JSON.stringify([kind, seed, star, axis]); let g = grown.get(key);
  if (!g) {
    const { pats, mounts } = kind === 'io' ? vents(seed, true) : { pats: [], mounts: [] }, n = 512, Tn = new Float32Array(n), warmth = 0.985 * star.T * Math.sqrt(star.radius);
    for (let i = 0; i < n; i++) Tn[i] = (warmth ** 4 * wide(-1 + 2 * i / (n - 1), star.radius) / wide(1, star.radius) + 180 ** 4) ** 0.25;
    if (grown.size > 3) grown.clear(); grown.set(key, g = { kind, seed: seed % 997, pats, mounts, axis, Tn });
  }
  return g;
}
/** Only what can reach a place within `far` m of `mid`. */
export function nearBy(g: LavaGlobe, mid: number[], far: number): LavaGlobe {
  const R = 1.8216e6, off = (p: Patera) => Math.acos(Math.min(1, Math.max(-1, p.d[0]! * mid[0]! + p.d[1]! * mid[1]! + p.d[2]! * mid[2]!))) * R;
  return { ...g, pats: g.pats.filter(p => off(p) < far + Math.max(p.big * 2.4, p.r * 6)), mounts: g.mounts.filter(p => off(p) < far + p.r * 1.6) };
}
/** Of a place: three colours, height m, warmth K, and the depth of the rock cloud over it. */
export const place = { r: 0, g: 0, b: 0, h: 0, T: 0, cl: 0 };
export function lavaPlace(a: LavaGlobe, d: number[], px: number): typeof place {
  const { seed } = a, R = 1.8216e6, P = a.pats, M = a.mounts, [x, y, z] = d as [number, number, number]; let r = 0, g = 0, b = 0, h = 0, T = 100, cl = 0;
  if (a.kind === 'io') {
    const w = swirl(d, 0.10, 2.3, seed), n1 = fbm(w[0]!, w[1]!, w[2]!, 0.7, 8, 0.6, px), wx = w[0]!, wy = w[1]!, wz = w[2]!, n2 = fbm(wx + 4, wy, wz, 0.33, 7, 0.62, px), n4 = fbm(x, y, z + 7, 0.10, 6, 0.62, px), pole = smooth(0.62, 0.92, Math.abs(z) + 0.10 * n1), frost = smooth(0.05, 0.42, n2 + 0.22 * (1 - Math.abs(z) * 2.2)) * (1 - pole), or = smooth(0.05, 0.6, n1 + 0.35 * n4);
    const put = (c: number[], k: number) => { r = mix(r, c[0]!, k); g = mix(g, c[1]!, k); b = mix(b, c[2]!, k); }; r = 0.56; g = 0.47; b = 0.22; put([0.50, 0.33, 0.13], or * 0.75); put([0.74, 0.71, 0.58], frost * 0.85); put([0.34, 0.235, 0.13], pole * 0.8); const grain = 1 + 0.35 * n4 + 0.18 * fbm(x, y, z, 0.025, 4, 0.65, px); r *= grain; g *= grain; b *= grain; put([0.40, 0.38, 0.15], smooth(0.35, 0.6, fbm(x + 9, y, z, 0.2, 5, 0.6, px)) * 0.4);
    h = 700 * fbm(x, y, z, 0.12, 7, 0.55, px) + 420 * smooth(0.0, 0.03, n1 - 0.12) + 300 * smooth(0, 0.025, n2 - 0.25);       // layered plains with scarps
    for (const p of M) { const c = x * p.d[0]! + y * p.d[1]! + z * p.d[2]!; if (c < 0.98) continue; const e = Math.acos(Math.min(1, c)) * R / p.r, s = e * (1 + 0.55 * n3(x * 22 + p.seed, y * 22, z * 22) + 0.25 * n3(x * 60, y * 60 + p.seed, z * 60)); if (s < 1) { const t = smooth(1, 0.72, s); h += p.big * t * (0.55 + 0.45 * ridge(x, y, z + p.seed, 0.03, 5, 0.6, px)); put([0.42, 0.36, 0.22], 0.5 * t); } }
    for (const p of P) {
      const c = x * p.d[0]! + y * p.d[1]! + z * p.d[2]!; if (c < 0.6) continue; const D = Math.acos(Math.min(1, c)) * R, e = D / p.r, w2 = 1 + 0.42 * n3(x * R / p.r * 0.9 + p.seed, y * R / p.r * 0.9, z * R / p.r * 0.9) + 0.16 * n3(x * R / p.r * 3 + p.seed, y * R / p.r * 3, z * R / p.r * 3), s = e * w2;
      if (p.big) { const t = D / p.big * (1 + 0.16 * n3(x * 9, y * 9, z * 9 + p.seed) + 0.06 * n3(x * 40, y * 40, z * 40)); if (p.kind === 1) { put([0.47, 0.155, 0.065], (Math.exp(-(((t - 1) / 0.20) ** 2)) * 0.78 + 0.16 * smooth(1, 0.4, t)) * (0.7 + 0.6 * n4)); } else put([0.80, 0.78, 0.68], Math.exp(-(((t - 0.9) / 0.32) ** 2)) * 0.6); }
      if (s < 4.5 && (p.seed % 3 === 0 || p.kind === 3)) { const lobe = fbm(x * 1, y, z + p.seed, p.r / R * 2.2, 5, 0.6, px), t = smooth(0.06, 0.2, lobe + 0.24 - 0.15 * e); put([0.10, 0.085, 0.05], t * 0.8); if (p.T > 600 && t > 0.6) T = Math.max(T, 160 + 260 * smooth(0.3, 0.7, n3(x * 300, y * 300, z * 300) + 0.3)); }
      if (s < 1.18) { const f = smooth(1.06, 0.96, s), isl = p.kind === 2 ? smooth(0.62, 0.5, Math.hypot(e, 0) * (1 + 0.3 * n3(x * 60, y * 60, z * 60)) + (y * p.d[0]! - x * p.d[1]! > 0 ? 0 : 0.25)) : 0, patch = p.kind === 2 ? 1 : smooth(-0.5, 0.05, n3(x * R / p.r * 1.7, y * R / p.r * 1.7 + p.seed, z * R / p.r * 1.7)); h -= 1300 * f * (1 - isl); put([0.045, 0.04, 0.03], f * (1 - isl) * (0.55 + 0.45 * patch)); if (p.T > 600) { const wall = Math.exp(-(((s - 0.93) / 0.05) ** 2)); const wv = p.kind === 2 ? smooth(0.05, 0, Math.abs((x * p.d[1]! - y * p.d[0]!) * R / p.r * 0.5 + 0.1)) : 0; const t0 = p.kind === 2 ? 300 + 90 * wv : 230 + 160 * sat(0.5 + n3(x * 220, y * 220, z * 220)); T = Math.max(T, f * (1 - isl) * Math.max(t0, wall * p.T * (0.5 + 0.5 * smooth(-0.2, 0.4, n3(x * 260, y * 260, z * 260 + p.seed))), wv * 420, p.kind !== 2 ? p.T * smooth(0.42, 0.62, n3(x * 330, y * 330, z * 330 + p.seed)) : 0)); } }
    }
    T = Math.max(T, 105);
  } else if (a.kind === 'magma') {
    const ax = a.axis, mu = x * ax[0]! + y * ax[1]! + z * ax[2]!, w = swirl(d, 0.09, 3.1, seed), wx = w[0]!, wy = w[1]!, wz = w[2]!, tu = Math.min((mu + 1) / 2, 0.99999) * (a.Tn.length - 1), base = mix(a.Tn[tu | 0]!, a.Tn[(tu | 0) + 1]!, tu - (tu | 0)), cur = fbm(wx, wy, wz, 0.42, 9, 0.6, px), fine = ridge(wx + 3, wy, wz, 0.11, 6, 0.58, px); T = Math.max(60, base + (base > 900 ? 85 * cur - 60 * (fine - 0.5) : 0));
    const n = fbm(x, y, z + 3, 0.30, 9, 0.56, px), melt = smooth(1405, 1470, base + 150 * n + 60 * cur), raftP = smooth(1900, 1450, base), rf = fbm(wx * 1, wy, wz + 9, 0.055, 6, 0.6, px), raft = melt * raftP * smooth(0.20 - 0.25 * raftP, 0.30 - 0.25 * raftP, rf); h = (1 - melt) * (500 + 2600 * Math.max(0, n) + 900 * ridge(x, y, z, 0.05, 6, 0.55, px)); const k = 0.055; r = k; g = k * 0.98; b = k * 0.97;
    if (melt > 0.02) { T = mix(T * 0.86, T, melt); T = mix(T, Math.min(T, 1060 + 170 * n3(x * 400, y * 400, z * 400)), raft); } if (melt < 0.98) { const v = 1 + 0.5 * n; const c = [0.13 * v, 0.118 * v, 0.108 * v]; r = mix(c[0]!, r, melt); g = mix(c[1]!, g, melt); b = mix(c[2]!, b, melt); const cr = smooth(0.80, 0.93, ridge(wx, wy, wz + 5, 0.13, 6, 0.5, px)) * smooth(-0.62, -0.05, mu + 0.12 * n); if (cr > 0.02) T = Math.max(T, mix(500, 1330, cr * smooth(-0.15, 0.35, n3(x * 25, y * 25, z * 25)))); }
    // rock cloud where vapour meets the cold side: streaks across the shore
    const band = smooth(0.42, 0.10, mu) * smooth(-0.40, -0.12, mu); cl = 1.8 * band * smooth(0.0, 0.62, fbm(wx * 1.0, wy, wz + 21, 0.22, 8, 0.6, px) + 0.55 * band - 0.18) + 0.25 * smooth(0.3, 0.8, fbm(wx + 7, wy, wz, 0.3, 7, 0.55, px)) * smooth(0.95, 0.5, mu) * smooth(-0.1, 0.3, mu);
  } else {
    const w = swirl(d, 0.20, 1.7, seed), wx = w[0]!, wy = w[1]!, wz = w[2]!, n = fbm(wx, wy, wz, 0.55, 10, 0.6, px), cells = ridge(wx + 2, wy, wz, 0.16, 7, 0.6, px), ax = a.axis, mu = x * ax[0]! + y * ax[1]! + z * ax[2]!, scar = smooth(0.35, 0.95, mu + 0.22 * n); T = 1610 + 170 * n + 150 * (cells - 0.55) + 560 * scar; const raft = smooth(0.05, 0.22, fbm(wx * 1, wy + 8, wz, 0.12, 8, 0.6, px) - 0.35 * scar - 0.03); T = mix(T, 1030 + 130 * n3(x * 90, y * 90, z * 90), raft * 0.92); r = g = b = 0.06; h = raft * 400;
    cl = 0.75 * smooth(0.05, 0.7, fbm(wx + 1, wy, wz * 2.0 + 13, 0.4, 9, 0.58, px) + 0.1);
  }
  // the picture's own finer grain, of both colour and warmth (strip)
  const det = 1 + 0.10 * fbm(x, y, z, 0.006, 3, 0.6, px);
  place.r = r * det; place.g = g * det; place.b = b * det; place.h = h; place.T = T * (1 + 0.25 * (det - 1)); place.cl = cl; return place;
}
