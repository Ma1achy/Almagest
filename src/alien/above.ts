/**
 * The worlds of the six peoples from high over a settlement (cloud/other-peoples f08aa4ddc, orbit.py `draw`): the old program's law of the ground, and its own grids of chance, so that every river, field and gorge
 * lies where it lay. Its shading by relief is relief here, its sea is a sea, its air and clouds are the engine's own. Not here: the street of cloud that the floating city makes, and the world without daylight.
 */
import type { Globe, Spot } from './old/wild-worlds/globe.ts';
import { Scene, type V3 } from './old/living-ground/kit.ts';
import { settle } from './old/other-peoples/grow.ts';
import { other } from './old/other-peoples/peoples.ts';

/** The chance of numpy's RandomState: the Mersenne twister, seeded with one number. */
export function chance(seed: number): () => number {
  const s = new Uint32Array(624); s[0] = seed; for (let i = 1; i < 624; i++) { const x = s[i - 1]! ^ (s[i - 1]! >>> 30); s[i] = Math.imul(1812433253, x) + i; }
  let at = 624;
  const next = () => {
    if (at === 624) { for (let k = 0; k < 624; k++) { const y = (s[k]! & 0x80000000) | (s[(k + 1) % 624]! & 0x7fffffff); s[k] = s[(k + 397) % 624]! ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); } at = 0; }
    let y = s[at++]!; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0;
  };
  return () => { const a = next() >>> 5, b = next() >>> 6; return (a * 67108864 + b) / 9007199254740992; };
}
const grids = new Map<number, Float32Array>();
const gridOf = (seed: number): Float32Array => { let g = grids.get(seed); if (!g) { const r = chance(seed); grids.set(seed, g = Float32Array.from({ length: 64 ** 3 }, r)); } return g; };
function noise(x: number, y: number, z: number, seed: number): number {
  const g = gridOf(seed), i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); let o = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) o += g[((i + a) & 63) * 4096 + ((j + b) & 63) * 64 + ((k + c) & 63)]! * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return o * 2 - 1;
}
/** `fine`: width of a sample in the noise's own lengths; what is smaller has its mean, none. */
export function fbm(x: number, y: number, z: number, s: number, n = 7, k = 0.52, fine = 0): number { let h = 0; for (let i = 0, f = 1, a = 1; i < n && f * fine < 1.4; i++, f *= 2.03, a *= k) h += noise(x * f + 7.1 * i, y * f + 7.1 * i, z * f + 7.1 * i, s + i) * a; return h; }
const sm = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: V3, b: V3, t: number): V3 => [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t], times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export type AboveId = 'latch-orbit' | 'umbrel-orbit' | 'pend-orbit' | 'thrum-orbit' | 'weft-orbit';
/** Height of the eye, km; how far it looks down, width of the picture and the sun over the middle, degrees; how steep the relief is; plots of a full town. */
const SEE: Record<AboveId, { h: number; down: number; fov: number; sun: [number, number]; steep: number; n: number }> = {
  'umbrel-orbit': { h: 16, down: 42, fov: 36, sun: [62, 14], steep: 0.045, n: 120 }, 'thrum-orbit': { h: 420, down: 24, fov: 40, sun: [48, 9], steep: 0.02, n: 24 }, 'weft-orbit': { h: 1100, down: 43, fov: 46, sun: [-52, 26], steep: 0, n: 84 },
  'pend-orbit': { h: 40, down: 38, fov: 36, sun: [74, 20], steep: 0.07, n: 64 }, 'latch-orbit': { h: 12, down: 52, fov: 34, sun: [-66, 13], steep: 0.018, n: 74 },
};
export const isAbove = (id: string): id is AboveId => id in SEE;
/** Of a town of a people, the share of a sample `cell` km wide that is roof, at x, y km from its middle. */
function townOf(who: string, n: number): (x: number, y: number, cell: number) => number {
  const p = other(who), lots = settle(p, { n, year: p.time.now }).lots, wide = Math.max(...lots.map(l => Math.hypot(l.x, l.y))) / 1000;
  return (x, y, cell) => {
    if (Math.hypot(x, y) > wide + 3 * cell + 0.1) return 0;
    let o = 0; for (const l of lots) { const r = Math.sqrt(Math.max(l.len * l.wide, 1)) / 2000, w = Math.max(cell * 0.7, r), dx = x - l.x / 1000, dy = y - l.y / 1000; o += Math.exp(-(dx * dx + dy * dy) / (2 * (w * 0.6) ** 2)) * Math.min(1, r * r * 4 / (w * w * 2.26)); }
    return Math.min(o, 1);
  };
}
/** Colour and height, m, at x away from the eye and y to its left, km, for samples `c` km wide. */
type Law = (x: number, y: number, c: number) => Omit<Spot, 'cloud'>;
const LAWS: Record<AboveId, () => Law> = {
  'umbrel-orbit': () => {
    const L = 8, S = SEE['umbrel-orbit'], town = townOf('umbrel', S.n), relief = (x: number, y: number, c: number) => fbm(x / L + 3, y / L + 3, 3, 11, 9, 0.56, c / L), a = S.sun[0] * Math.PI / 180, e = S.sun[1] * Math.PI / 180, to = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)] as const;
    // Nobody of this people builds on water.
    const towns = Array.from({ length: 26 }, (_, i) => { const r = chance(i), cx = i ? (r() - 0.5) * 34 : 0, cy = i ? (r() - 0.5) * 26 : 0; return { cx, cy, share: i ? 0.8 : 1 }; }).filter(t => sm(-0.16, -0.19, relief(t.cx, t.cy, 0.02)) <= 0.02);
    return (x, y, c) => {
      const h = relief(x, y, c), v = fbm(x / (L * 0.23) + 9, y / (L * 0.23) + 9, 9, 31, 6, 0.52, c / L / 0.23), sea = sm(-0.16, -0.19, h); if (sea > 0.5) return { h: S.steep * L * 1000 * (h + 0.175) - 1, c: [0.02, 0.025, 0.035] };
      const gx = (relief(x + 0.02 * L, y, c) - h) / 0.02 * S.steep, gy = (relief(x, y + 0.02 * L, c) - h) / 0.02 * S.steep, facing = Math.max(0, (to[2] - gx * to[0] - gy * to[1]) / Math.sqrt(1 + gx * gx + gy * gy));
      // Frost behind every ridge.
      let A = mix([0.045, 0.040, 0.042], [0.17, 0.12, 0.085], sm(-0.3, 0.55, v + h * 0.5)); A = mix(A, [0.62, 0.66, 0.72], 0.5 * sm(0.10, -0.02, facing));
      for (const t of towns) { const X = x - t.cx, Y = y - t.cy; if (Math.abs(X) > 4 || Math.abs(Y) > 4) continue; A = mix(A, [0.46, 0.36, 0.27], town(X, Y, c) * t.share); A = mix(A, [0.10, 0.085, 0.035], 0.5 * Math.exp(-((X / 0.9) ** 2 + (Y / 1.3) ** 2)) * sm(-0.1, 0.2, Math.sin(Y * 34 + 2 * v))); }
      return { h: Math.max(0.5, S.steep * L * 1000 * (h + 0.175)), c: A };
    };
  },
  'latch-orbit': () => {
    const L = 6, S = SEE['latch-orbit'], town = townOf('latch', S.n);
    return (x, y, c) => {
      const h = fbm(x / L + 3, y / L + 3, 3, 11, 9, 0.56, c / L), v = fbm(x / (L * 0.23) + 9, y / (L * 0.23) + 9, 9, 31, 6, 0.52, c / L / 0.23), pale = 0.10 * sm(0.35, 0.6, fbm(x * 4 + 5, y * 4 + 5, 5, 71, 4, 0.52, 4 * c)), base = mix([0.20, 0.155, 0.085], [0.34, 0.27, 0.15], sm(-0.5, 0.5, v));
      let A: V3 = [base[0] + pale, base[1] + pale, base[2] + pale]; A = mix(A, [0.27, 0.185, 0.115], town(x, y, c)); A = mix(A, [0.22, 0.165, 0.11], 0.45 * Math.exp(-(x * x + y * y) / (2 * 0.05 ** 2)));
      // The river's bank lies in its own shade.
      return { h: 300 + S.steep * L * 1000 * h, c: times(A, 1 - 0.55 * Math.exp(-(((y - 0.35 * Math.sin(x * 1.7) - 0.1 * v) / 0.035) ** 2))) };
    };
  },
  'pend-orbit': () => {
    const L = 20, S = SEE['pend-orbit'];
    return (x, y, c) => {
      const h = fbm(x / L + 3, y / L + 3, 3, 11, 9, 0.56, c / L), v = fbm(x / (L * 0.23) + 9, y / (L * 0.23) + 9, 9, 31, 6, 0.52, c / L / 0.23), way = Math.min(Math.abs(y - 1.6 * Math.sin(x / 5) - 0.8 * v), Math.abs(x * 0.5 + y * 0.4 + 6 - 1.2 * v) + 0.1);
      const A = mix([0.30, 0.19, 0.12], [0.44, 0.30, 0.19], sm(-0.4, 0.4, v + 0.3 * Math.sin(h * 60)));
      return { h: 2500 + S.steep * L * 1000 * h, c: times(A, (1 - 0.35 * sm(0.4, 0.05, way)) * (1 - 0.85 * sm(0.055, 0.03, way))) };
    };
  },
  'thrum-orbit': () => { const L = 210, S = SEE['thrum-orbit']; return (x, y, c) => { const v = fbm(x / (L * 0.23) + 9, y / (L * 0.23) + 9, 9, 31, 6, 0.52, c / L / 0.23); return { h: 6000 + S.steep * L * 1000 * fbm(x / L + 3, y / L + 3, 3, 11, 9, 0.56, c / L), c: mix([0.05, 0.055, 0.035], [0.24, 0.17, 0.10], sm(-0.35, 0.5, v)) }; }; },
  // Bands of bloom down the stream of each city, under a little clear water.
  'weft-orbit': () => {
    const L = 550, cities = Array.from({ length: 16 }, (_, i) => { const r = chance(100 + i); return i ? [(r() - 0.35) * 1700, (r() - 0.5) * 1500] as const : [-120, 40] as const; });
    return (x, y, c) => {
      const v = fbm(x / (L * 0.23) + 9, y / (L * 0.23) + 9, 9, 31, 6, 0.52, c / L / 0.23), w0 = 1.6 * fbm(x / 420 + 1, y / 420 + 1, 1, 51, 4, 0.52, c / 420), w1 = fbm(x / 260 + 40, y / 260 + 40, 40, 61, 5, 0.52, c / 260); let B = 0;
      for (const [cx, cy] of cities) { const dx = cx - x, down = Math.max(dx, 0), dy = y - cy + 70 * w0 * Math.min(down / 200, 2) + 28 * w1 * Math.min(down / 60, 1.5); B += Math.exp(-((dy / (7 + 0.085 * down)) ** 2)) * sm(-4, 14, dx) * Math.exp(-down / 620) * (0.55 + 0.45 * Math.sin(dx / 23 + 5 * w1)) * (0.7 + 0.5 * v); }
      B = Math.min(1.2, Math.max(0, B)); return { h: -1, c: [0.012 + 0.020 * B, 0.036 + 0.150 * B, 0.062 + 0.045 * B] };
    };
  },
};
/** The globe, in directions of the place under the middle of the picture. */
export function aboveGlobe(id: AboveId, radiusM: number): Globe { const law = LAWS[id](), R = radiusM / 1000; return (u, fp) => ({ ...law(u[0] * R, u[1] * R, fp * R), cloud: 0 }); }
/** Eye and look over a globe of this size, m, on the place's axes; the ground right there, bare. */
export function aboveView(id: AboveId, radiusM: number): { scene: Scene; view: Record<string, unknown> } {
  const s = SEE[id], R = radiusM / 1000, d = s.down * Math.PI / 180, far = s.h / Math.sin(d), e = [0, R + s.h] as const, f = [Math.cos(d), -Math.sin(d)] as const, c0 = [f[0] * far, e[1] + f[1] * far] as const, l = Math.hypot(...c0), up = [c0[0] / l, c0[1] / l] as const, east = [up[1], -up[0]] as const;
  const on = (p: readonly [number, number], less = 0): V3 => [1000 * (p[0] * east[0] + p[1] * east[1]), 0, 1000 * (p[0] * up[0] + p[1] * up[1] - less)], eye = on(e, R), way = on(f), sc = new Scene();
  return { scene: sc, view: { size: [1600, 1000], eye, look: eye.map((x, i) => x + way[i]!) as V3, fov: s.fov, sun: s.sun } };
}
