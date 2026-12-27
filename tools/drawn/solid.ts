/** Study scenes P and L and the crossing cases: simple solids lit by one sun, filling the same input contract as the engine will (docs/drawn-modes.md, 4 and 4a). */
import { fbm3, name, noise3, unit } from '../../src/engine/drawn/placement/chance';
export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], len = (a: V) => Math.hypot(a[0], a[1], a[2]), norm = (a: V): V => mul(a, 1 / (len(a) || 1)), cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export interface Cam { eye: V; at: V; focal: number; w: number; h: number; up?: V }
export function camera(c: Cam) { const f = norm(add(c.at, c.eye, -1)), r = norm(cross(f, c.up ?? [0, 0, 1])), u = cross(r, f);
  return { ...c, f, r, u, ray: (x: number, y: number): V => norm([0, 1, 2].map(i => f[i]! * c.focal + r[i]! * (x - c.w / 2) + u[i]! * (c.h / 2 - y)) as V),
    see(p: V): [number, number, number, number] { const d = add(p, c.eye, -1), z = dot(d, f), s = c.focal / (Math.abs(z) < 1e-6 ? 1e-6 : z); return [c.w / 2 + dot(d, r) * s, c.h / 2 - dot(d, u) * s, z, len(d)]; } }; }
export type Eye3 = ReturnType<typeof camera>;
export interface Hit { t: number; item: number; n: V; albedo: number }
/** Everything a drawn mode may read of a picture. */
export interface Look { w: number; h: number; light: Float32Array; own: Float32Array; direct: Float32Array; dist: Float32Array; item: Int32Array; normal: Float32Array }
export const blank = (w: number, h: number): Look => ({ w, h, light: new Float32Array(w * h), own: new Float32Array(w * h), direct: new Float32Array(w * h), dist: new Float32Array(w * h), item: new Int32Array(w * h).fill(-1), normal: new Float32Array(3 * w * h) });
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const enc = (x: number) => Math.min(1, Math.max(0, x)) ** (1 / 2.2);

export interface Ball { at: V; r: number; item: number; albedo: (n: V) => number; rough: number }
export const hitBall = (o: V, d: V, b: Ball): number => { const q = add(o, b.at, -1), B = dot(q, d), D = B * B - dot(q, q) + b.r * b.r; if (D < 0) return 0; const t = -B - Math.sqrt(D); return t > 1e-6 ? t : 0; };
/** Slope of a ball's relief, from smooth noise in its own frame. */
export const relief = (n: V, k: number, seed: number): V => { if (!k) return n; const e = .02, f = (p: V) => fbm3(seed, p[0] * 3, p[1] * 3, p[2] * 3, 4), h = f(n); return norm(add(n, [f([n[0] + e, n[1], n[2]]) - h, f([n[0], n[1] + e, n[2]]) - h, f([n[0], n[1], n[2] + e]) - h], -k / e)); };

/** Land as a stored height map, kept in memory once; z up. */
export interface Land { size: number; n: number; h: Float32Array; at(x: number, y: number): number; slope(x: number, y: number): V }
export function land(seed: number, size: number, height: (x: number, y: number) => number, n = 768): Land { const h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = height((i / (n - 1) - .5) * size, (j / (n - 1) - .5) * size); void seed;
  const at = (x: number, y: number) => { const u = Math.min(Math.max((x / size + .5) * (n - 1), 0), n - 1.001), v = Math.min(Math.max((y / size + .5) * (n - 1), 0), n - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * n + i; return (h[o]! * (1 - f) + h[o + 1]! * f) * (1 - g) + (h[o + n]! * (1 - f) + h[o + n + 1]! * f) * g; };
  const e = size / n * 1.5; return { size, n, h, at, slope: (x, y) => norm([at(x - e, y) - at(x + e, y), at(x, y - e) - at(x, y + e), 2 * e]) }; }
export function hitLand(l: Land, o: V, d: V, far: number): number { let t = 0, p = 0, top = 0; for (let i = 0; i < 420 && t < far; i++) { const x = o[0] + t * d[0], y = o[1] + t * d[1], z = o[2] + t * d[2], g = Math.max(l.at(x, y), 0), q = z - g; if (q < 0) { let a = p, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (o[2] + m * d[2] < Math.max(l.at(o[0] + m * d[0], o[1] + m * d[1]), 0)) b = m; else a = m; } return b; } p = t; top = q; t += Math.max(.35 * top, .0015 * t + l.size / l.n * .3); } return 0; }
export interface Clump { at: V; r: number; flat: number }
export interface Tree { at: V; tall: number; clumps: Clump[]; id: number; lean: number }
export const hitClump = (o: V, d: V, c: Clump): number => { const k = 1 / c.flat, q: V = [o[0] - c.at[0], o[1] - c.at[1], (o[2] - c.at[2]) * k], e: V = [d[0], d[1], d[2] * k], A = dot(e, e), B = dot(q, e), D = B * B - A * (dot(q, q) - c.r * c.r); if (D < 0) return 0; const t = (-B - Math.sqrt(D)) / A; return t > 0 ? t : 0; };
export const clumpNormal = (p: V, c: Clump): V => norm([p[0] - c.at[0], p[1] - c.at[1], (p[2] - c.at[2]) / c.flat ** 2]);
export function tree(x: number, y: number, z: number, tall: number, seed: number): Tree { const id = name(seed, 77), clumps: Clump[] = [], n = 7, lean = .12 * (unit(id, 1) - .5);
  for (let i = 0; i < n; i++) { const a = i * 2.4 + unit(id, 10 + i), h = i / (n - 1), r = tall * (.2 + .1 * unit(id, 20 + i)) * (1 - .35 * h); clumps.push({ at: [x + Math.cos(a) * tall * .2 * (1 - .8 * h) + lean * tall, y + Math.sin(a) * tall * .2 * (1 - .8 * h), z + tall * (.45 + .42 * h)], r, flat: .78 }); }
  return { at: [x, y, z], tall, clumps, id, lean }; }
export { noise3, fbm3 };
