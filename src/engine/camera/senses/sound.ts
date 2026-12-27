import { mirrored } from '../../sound/room/surface';
import { type Air, loss } from './air';

export interface Stuff { rho: number; c: number; rough: number; hurst: number }
// source: the rock world's tracer (cloud/rock-world), whose picture by echoes these six give; PRIOR.
export const STUFF: Record<string, Stuff> = { basalt: { rho: 2900, c: 5600, rough: 0.08, hurst: 0.7 }, glass: { rho: 2700, c: 5700, rough: 0.002, hurst: 0.8 }, dust: { rho: 1300, c: 420, rough: 0.012, hurst: 0.6 }, crystal: { rho: 2650, c: 5900, rough: 0.0008, hurst: 0.9 }, silicone: { rho: 1080, c: 1010, rough: 0.004, hurst: 0.7 }, melt: { rho: 2650, c: 2600, rough: 0.01, hurst: 0.8 } };
// source: Pierce 1981, Acoustics, eq. 3-6.7: fluid against fluid; rock's own shear is left out.
export function throws(a: { rho: number; sound: number }, s: { rho: number; c: number }, cos = 1): number { const z1 = a.rho * a.sound, z2 = s.rho * s.c, sin2 = (s.c / a.sound) ** 2 * (1 - cos * cos); if (sin2 >= 1) return 1; const ct = Math.sqrt(1 - sin2), r = (z2 * cos - z1 * ct) / (z2 * cos + z1 * ct); return r * r; }
export const mirror = (s: Stuff, wave: number, cos: number): number => mirrored({ densityKgM3: s.rho, soundMps: s.c, reliefM: s.rough, hurst: s.hurst }, wave, cos);
export const sharp = (q: { sound: number }, f: number, wide: number): number => 1.22 * q.sound / f / wide;
export const left = (q: Air, f: number, out: number, back: number): number => Math.exp(-2 * loss(q, f) * (out + back)) / (4 * Math.PI * out * out);
export const shift = (q: { sound: number }, v: number): number => (q.sound + v) / (q.sound - v);
export const late = (q: { sound: number }, out: number, back: number): number => (out + back) / q.sound;
