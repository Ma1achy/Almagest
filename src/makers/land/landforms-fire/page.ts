// The page of ground that the fire landforms read and write: one square map in metres, z up, with named planes.
// No drawing here; ground.ts hands a page on through ../landforms/interface.md. All planes are shared memory, so worker threads can fill them in rows.
import { fbm, quad, bil, rnd, shared } from '../planet-lava/fast.ts';

/** What a landform may know of its world. Taken from the body record and the land maps at the place. */
export interface Site {
  g: number;                  // m/s2
  air: number;                // surface pressure, Pa
  T: number;                  // mean surface temperature, K
  rain: number;               // liquid falling, m a year (of whatever substance rains there)
  wind: [number, number];     // steady wind that carries ash and dunes, m/s (x east, y north)
  sea: number | null;         // level of the nearest sea, m, or none
  seed: number;
}
export const EARTH: Site = { g: 9.81, air: 101325, T: 285, rain: 1, wind: [6, 2], sea: null, seed: 1 };
/** Top material of a cell. The drawing side owns the colour and grain of each. */
export const MAT = { soil: 0, lava: 1, ash: 2, scoria: 3, pumice: 4, gravel: 5, dome: 6, rock: 7, sinter: 8, mud: 9, sulphur: 10, ice: 11, granite: 12, dike: 13, frost: 14, tuff: 15, sand: 16, reef: 17, columns: 18 } as const;
export const PLANES = ['h', 'mat', 'id', 'thick', 'ash', 'age', 'veg', 'snow', 'water', 'open', 'tint', 'heat', 'dx', 'dy'] as const;
export type Plane = typeof PLANES[number];
export const NOWATER = -1e6;
export interface Patch extends Record<Plane, Float32Array> { n: number; size: number }
/** New page. Coordinates run from -size/2 to size/2; cell centres at (i + 0.5) size / n. */
export function newPatch(n: number, size: number, base: (x: number, y: number) => number = () => 0): Patch {
  const p = { n, size } as Patch; for (const k of PLANES) p[k] = shared(n * n); p.water.fill(NOWATER); p.id.fill(-1); p.age.fill(1e5); p.dy.fill(-1);
  const c = size / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) p.h[j * n + i] = base((i + 0.5) * c - size / 2, (j + 0.5) * c - size / 2); return p;
}
/** Run f for every cell. */
export function each(p: Patch, f: (x: number, y: number, q: number) => void): void { const { n } = p, c = p.size / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f((i + 0.5) * c - p.size / 2, (j + 0.5) * c - p.size / 2, j * n + i); }
export const cellOf = (p: Patch, x: number, y: number) => { const c = p.size / p.n, i = Math.min(p.n - 1, Math.max(0, Math.floor((x + p.size / 2) / c))), j = Math.min(p.n - 1, Math.max(0, Math.floor((y + p.size / 2) / c))); return j * p.n + i; };
export const hAt = (p: Patch, x: number, y: number) => { const c = p.size / p.n; return quad(p.h, p.n, p.n, (x + p.size / 2) / c - 0.5, (y + p.size / 2) / c - 0.5); };
const NEAR = new Set<Plane>(['mat', 'id', 'dx', 'dy', 'water']);
/** Same ground on a finer (or shifted, smaller) page. Smooth planes by spline, names by nearest cell with a roughened edge. */
export function refine(p: Patch, n: number, size = p.size, cx = 0, cy = 0): Patch {
  const o = newPatch(n, size), c = p.size / p.n; each(o, (x, y, q) => {
    const X = x + cx, Y = y + cy, u = (X + p.size / 2) / c - 0.5, v = (Y + p.size / 2) / c - 0.5, w = 0.9, a = Math.min(p.n - 1, Math.max(0, Math.round(u + w * fbm(X / c, Y / c, 3.5, 4, 3, 0.6, 0.3)))), b = Math.min(p.n - 1, Math.max(0, Math.round(v + w * fbm(X / c, Y / c, 8.5, 4, 3, 0.6, 0.3)))), z = b * p.n + a;
    for (const k of PLANES) o[k][q] = k === 'h' ? quad(p.h, p.n, p.n, u, v) : NEAR.has(k) ? p[k][z]! : bil(p[k], p.n, p.n, u, v);
  }); return o;
}
export { rnd };
