/** The ground of a place by its causes: living-places/land.ts, without the hills solved by ../planet-climate, which the engine's own land stands for. */
import { mix, noise, sat, smooth, type V3 } from '../../kit';
import type { Spot } from '../site';
import type { Cause } from './cause';
import type { Land } from './stand';

export interface Ground { cause: Cause; seed: number; 
  /** near relief, m: broad swells, hummocks of frost or roots, small bumps */ swell?: number; hummock?: number; rough?: number; /** size of the swells, m */ wide?: number;
  /** a shape laid over all, m */ shape?: (x: number, y: number) => number; /** level of standing or slow water */ water?: number; /** metres from the waterline where a river runs */ bank?: (x: number, y: number) => number;
  /** wetness and soil put right by the place itself */ change?: (x: number, y: number, p: Spot) => void; cover?: (x: number, y: number) => number; /** degrees from east where the sun side faces */ sunny?: number }
export interface Country extends Land { high(x: number, y: number, fp: number): number; }
export function country(o: Ground): Country {
  const c = o.cause, sd = o.seed, sw = o.swell ?? 0.8, W = o.wide ?? 60, hu = o.hummock ?? 0.05, ro = o.rough ?? 0.02;
  // relief finer than the footprint asked for is left out, so a coarse mesh does not sample noise
  const high = (x: number, y: number, fp: number): number => { let z = o.shape ? o.shape(x, y) : 0; const a = (l: number) => smooth(0.7, 0.3, fp / l); if (sw) { const w = a(W * 0.4); if (w) z += 0.6 * sw * w * (noise(x / W, y / W, 0.5, sd) + 0.35 * noise(x / W * 2.7, y / W * 2.7, 1.5, sd + 1)); } if (hu) { const w = a(1.3); if (w) { const n = noise(x / 2.4, y / 2.4, 2.5, sd + 2), m = noise(x / 0.95, y / 0.95, 3.5, sd + 3); z += hu * w * (0.7 * n + 0.35 * Math.max(0, m)); } } if (ro) { const w = a(0.35); if (w) z += 0.6 * ro * w * (noise(x / 0.41, y / 0.41, 4, sd + 4) + 0.55 * noise(x / 0.17, y / 0.17, 5, sd + 5) * a(0.15) + 0.35 * noise(x / 0.062, y / 0.062, 6, sd + 6) * a(0.05)); } return z; };
  const sunA = (o.sunny ?? 270) * Math.PI / 180, L: Country = { cause: c, seed: sd, cover: 1, land: o.cover, water: o.water, bank: o.bank, high, at(x, y): Spot {
    const r = Math.hypot(x, y), fp = r < 400 ? 0.5 : 6, e = r < 400 ? 1.2 : 12, z = high(x, y, fp), gx = (high(x + e, y, fp) - high(x - e, y, fp)) / (2 * e), gy = (high(x, y + e, fp) - high(x, y - e, fp)) / (2 * e), sl = Math.hypot(gx, gy), low = noise(x / W, y / W, 0.5, sd) + 0.35 * noise(x / W * 2.7, y / W * 2.7, 1.5, sd + 1);
    // hollows keep water, sun sides lose it; steep ground keeps little soil; height cools the air
    const sun = -(gx * Math.cos(sunA) + gy * Math.sin(sunA)) / Math.sqrt(1 + sl * sl), p: Spot = { z, gx, gy, T: c.T - 0.0065 * (z > 60 || z < -60 ? z : 0) + 1.6 * sun, wet: sat(c.wet - 0.10 * low * (sw ? 1 : 0) - 0.14 * sun - 0.10 * smooth(0.3, 0.9, sl) + 0.05 * noise(x / 9, y / 9, 6, sd)), soil: sat((c.soil + 0.22 * noise(x / 13, y / 13, 8, sd) + 0.12 * noise(x / 3.7, y / 3.7, 9, sd)) * smooth(1.35, 0.55, sl)) };
    if (o.water !== undefined) p.wet = Math.max(p.wet, 1 - 0.42 * sat((z - o.water) / 0.9)); if (o.bank) { const b = o.bank(x, y); if (b < 14) p.wet = Math.max(p.wet, 1 - 0.40 * sat(b / 14)); } o.change?.(x, y, p); return p; } }; return L;
}
/** Bare earth by what made it: dark with humus where cool and wet, red where hot and long weathered, pale where dry. Mean reflectance, linear; PRIOR within measured .05 to .35. */
export function earth(c: Cause): V3 { const humus = smooth(20, 4, c.T) * smooth(0.25, 0.6, c.wet), red = smooth(15, 25, c.T) * smooth(0.10, 0.3, c.wet), dry = smooth(0.28, 0.08, c.wet), a: V3 = [0.115, 0.083, 0.056], b: V3 = [0.055, 0.042, 0.032], r: V3 = [0.17, 0.082, 0.042], d: V3 = [0.27, 0.205, 0.145]; return [0, 1, 2].map(i => { let v = mix(a[i]!, b[i]!, humus); v = mix(v, r[i]!, red * 0.85); return mix(v, d[i]!, dry); }) as V3; }
