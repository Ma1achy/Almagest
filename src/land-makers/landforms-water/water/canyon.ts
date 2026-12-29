// Canyons: a river cuts down through a flat pile of beds; soft beds wear back into slopes, hard ones stand as cliffs above them.
// Cause: uplift faster than the side slopes can follow, layered rock, dry climate (thin soil). In uniform rock the same rule gives a V-shaped gorge.
import { type Bed, type Region, clamp, cover, f2, n2, smooth, spread } from '../region.ts';
import { relief } from '../relief.ts';
import { type Path, along, migrate, lazy } from './meander.ts';

export interface Layer { thick: number; hard: number; steep: number; rgb: [number, number, number] }   // hard: wear 1/hard; steep: slope that holds
export const stack = (l: Layer[], base = 0): Bed[] => { let z = base; return l.map(q => ({ top: z += q.thick, hard: q.hard, rgb: q.rgb })); };
/** Bed tops and slopes like the walls of the Colorado's great canyon, bottom up. Thicknesses PRIOR, rounded; colours by eye of the rock, linear. */
export const GRAND: Layer[] = [
  { thick: 420, hard: 1.3, steep: 1.15, rgb: [0.105, 0.085, 0.078] }, { thick: 65, hard: 5, steep: 3.5, rgb: [0.23, 0.145, 0.085] }, { thick: 115, hard: 0.35, steep: 0.33, rgb: [0.21, 0.195, 0.125] }, { thick: 95, hard: 2.4, steep: 1.3, rgb: [0.30, 0.225, 0.145] },
  { thick: 170, hard: 9, steep: 6, rgb: [0.36, 0.185, 0.115] }, { thick: 70, hard: 0.6, steep: 0.6, rgb: [0.32, 0.15, 0.095] }, { thick: 45, hard: 5, steep: 3.5, rgb: [0.37, 0.20, 0.13] }, { thick: 60, hard: 0.6, steep: 0.6, rgb: [0.31, 0.14, 0.09] }, { thick: 50, hard: 5, steep: 3.5, rgb: [0.38, 0.215, 0.14] }, { thick: 85, hard: 0.35, steep: 0.55, rgb: [0.31, 0.135, 0.085] },
  { thick: 110, hard: 8, steep: 6, rgb: [0.47, 0.375, 0.26] }, { thick: 75, hard: 0.8, steep: 0.75, rgb: [0.42, 0.34, 0.24] }, { thick: 95, hard: 7, steep: 4.5, rgb: [0.42, 0.355, 0.26] }];
export interface CanyonIn { layers: Layer[]; base: number; plateau: number; river: Path; W: number; drop: number; floor: number; steps?: number[]; roll?: number; dt?: number; dry: number }
/** Cuts from the plateau down to the river's level along the path. */
export function canyon(r: Region, q: CanyonIn): void {
  const { n, dx } = r, N = n * n, S = n * dx, beds = stack(q.layers, q.base), P = beds[beds.length - 1]!.top, best = new Float32Array(N), stamp = new Int32Array(N).fill(-1), dist = new Float32Array(N).fill(1e9), at = new Float32Array(N); r.beds = beds; r.bedPeriod = 1e6;
  along(r, q.river, S * 0.08, (i, o, s) => { dist[i] = Math.abs(o); at[i] = s; }, best, stamp, 0);
  const look = new Uint8Array(4096); let j = 0; for (let z = 0; z < 4096; z++) { while (j < beds.length - 1 && beds[j]!.top <= z) j++; look[z] = j; } const lay = (z: number) => q.layers[look[clamp(z, 0, 4095) | 0]!]!, level = (s: number) => q.floor + q.drop * (1 - s / q.river.n), cell = (x: number, y: number) => Math.min(n - 1, (y / dx) | 0) * n + Math.min(n - 1, (x / dx) | 0);
  relief(r, { uplift: () => 0, start: (x, y) => q.plateau + (q.roll ?? 25) * n2(x / 2600, y / 2600, r.seed + 5) + 0.35 * (q.roll ?? 25) * n2(x / 600, y / 600, r.seed + 6), fix: (x, y, d) => { const i = cell(x, y); return dist[i]! < Math.max(q.W * 0.5, d * 0.75) ? level(at[i]!) : null; }, bed: (_, h) => 1 / lay(h).hard, steepness: h => lay(h).steep * (h > P - 30 ? 0.9 : 1), steps: q.steps ?? [70, 50, 30, 22], dt: q.dt ?? 1.2, run: q.dry, silt: 0.2 });
  const deb = cover(r, 'debris'), g = cover(r, 'grass'), so = cover(r, 'soil'), sand = cover(r, 'sand');
  for (let i = 0; i < N; i++) { const x = i % n, y = (i / n) | 0, X = x * dx, Y = y * dx, h = r.rock[i]!, sx = x && x < n - 1 ? (r.rock[i + 1]! - r.rock[i - 1]!) / 2 / dx : 0, sy = y && y < n - 1 ? (r.rock[i + n]! - r.rock[i - n]!) / 2 / dx : 0, s = Math.hypot(sx, sy), k = n2(X / 160, Y / 160, 3) + 0.6 * n2(X / 40, Y / 40, 4); deb[i] = 0.62 * smooth(0.95, 0.6, s) * smooth(0.28, 0.42, s) * smooth(-0.6, 0.8, k); so[i] = 0.75 * smooth(0.30, 0.12, s); g[i] = smooth(0.35, 0.15, s) * smooth(-0.4, 1.4, k) * 0.8 * smooth(P - 400, P - 60, h);
    if (dist[i]! < q.W * 0.62) { const u = dist[i]! / (q.W / 2), l = level(at[i]!); r.rock[i] = Math.min(h, l - 6 * Math.max(0, 1 - u * u) + (u > 1 ? (u - 1) * 6 : 0)); r.water[i] = l - 1; const k = Math.min(q.river.n - 2, at[i]! | 0), ax = q.river.x[k + 1]! - q.river.x[k]!, ay = q.river.y[k + 1]! - q.river.y[k]!, m = Math.hypot(ax, ay) || 1; r.vx[i] = ax / m * 2; r.vy[i] = ay / m * 2; r.silt[i] = 0.12; sand[i] = 1; } else sand[i] = smooth(q.W * 1.6, q.W * 0.7, dist[i]!) * smooth(0.5, 0.2, s) * 0.9; void f2; }
  spread(r, 3);
}
export { lazy, migrate };
