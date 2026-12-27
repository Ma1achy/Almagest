import { type Channel, type Air, channelsOf, dustAt } from './air';
import type { Bands } from '../../core/bands';
import { gasScaleM } from '../../core/gas-scale';
import type { BodyFrame } from './body-frame';
import { AU_M } from './scene';

const GALAXY = 1e4;
// source: Least share of scattered light that gas sends one way, a steradian: across the light (Rayleigh's 3 / 16 pi).
const LEAST = 3 / (16 * Math.PI);
const PC_AU = 206265, SUN_K = 5772, SUN_M = 6.957e8;
const known = new Map<string, Channel[]>();
function channels(a: Air, gravity: number, bands: Bands): Channel[] {
  const key = JSON.stringify([a, gravity, bands]); let c = known.get(key);
  if (!c) { if (known.size > 7) known.clear(); known.set(key, c = channelsOf(a, gravity, bands)); }
  return c;
}
export function airOverGalaxy(a: Air, gravity: number, bands: Bands, sinUp: number, suns: number, h: number): number {
  if (sinUp <= 0) return 0;
  const H = gasScaleM(a, gravity), thin = Math.exp(-Math.max(h, 0) / H), dust = dustAt(Math.max(h, 0), H), ways = 1 + 1 / (sinUp + 0.025);
  const over = channels(a, gravity, bands).map(c => { const gas = c.gas * H * thin, all = gas + c.dust * H * dust; return LEAST * gas * Math.exp(-all * ways) * suns * PC_AU ** 2 / (GALAXY / (4 * Math.PI)) / (4 * Math.PI); });
  return over.length ? Math.min(...over) : 0;
}
const TIMES = 1e3;
const COOLEST = 3500;
export function outshone(f: BodyFrame, bands: Bands): boolean {
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  for (const [i, s] of f.order.entries()) {
    if (!s.air || !s.gravity) continue;
    const c = f.eyeKm[i]!, d = Math.hypot(...c), h = d * 1e3 - s.radiusM;

    if (h > gasScaleM(s.air, s.gravity)) continue;
    for (const [k, sun] of f.order.entries()) {
      if (sun.albedo !== undefined || sun.hole || sun.land || !(sun.temperatureK >= COOLEST)) continue;
      const to = f.eyeKm[k]!, r = Math.hypot(...to), sinUp = -dot(to, c) / r / d;

      const hidden = f.order.some((x, j) => j !== k && j !== i && Math.hypot(...f.eyeKm[j]!) < r && Math.acos(Math.min(1, dot(to, f.eyeKm[j]!) / r / Math.hypot(...f.eyeKm[j]!))) < 1.5 * (x.radiusM / 1e3 / Math.hypot(...f.eyeKm[j]!) + sun.radiusM / 1e3 / r));
      if (hidden) continue;
      const suns = (sun.radiusM / SUN_M) ** 2 * (sun.temperatureK / SUN_K) ** 4 * (AU_M / (r * 1e3)) ** 2;
      if (airOverGalaxy(s.air, s.gravity, bands, sinUp, suns, h) > TIMES) return true;
    }
  }
  return false;
}
const IN_SYSTEM_M = 1e14;
export interface GalaxySky { outshone: boolean; within: boolean }
export const DARK_SKY: GalaxySky = { outshone: false, within: false };
export const skyFrom = (f: BodyFrame, bands: Bands): GalaxySky => ({ outshone: outshone(f, bands), within: f.distanceM < IN_SYSTEM_M });
