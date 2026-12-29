/**
 * Whether the lit air over the eye outshines the galaxy behind it, in every channel and every direction: then the galaxy need not be drawn. By
 * laws alone, and on the safe side: the least light that one scattering in the gas sends down, against the brightest part of a galaxy.
 */
import type { Bands, BodyFrame } from './frame';
import { AU_M } from './scene';
import { channelsOf, dustAt, type Air, type Channel } from './air';
import { gasScaleM } from '../../core/gas-scale';

/** Suns a square parsec, seen from inside: of a galaxy's bright middle. Some old, dense cores have more, over a small part of the sky. */
const GALAXY = 1e4;
/** The air must be so many times as bright: less than a thousandth is lost, under a step of a screen. */
const TIMES = 1e3;
/** Least share of scattered light that gas sends one way, a steradian: across the light (Rayleigh's 3 / 16 pi). */
const LEAST = 3 / (16 * Math.PI);
const SUN_K = 5772, SUN_M = 6.957e8, PC_AU = 206265;
/** Stars cooler than this send too little blue for the count in whole suns. */
const COOLEST = 3500;

const known = new Map<string, Channel[]>();
function channels(a: Air, gravity: number, bands: Bands): Channel[] {
  const key = JSON.stringify([a, gravity, bands]); let c = known.get(key);
  if (!c) { if (known.size > 7) known.clear(); known.set(key, c = channelsOf(a, gravity, bands)); }
  return c;
}

/** Light of the air straight up over the brightest galaxy, in the channel where that is least. `sinUp`: of the sun; `suns`: what falls there, in Suns at 1 AU; `h`: the eye over the ground, m. */
export function airOverGalaxy(a: Air, gravity: number, bands: Bands, sinUp: number, suns: number, h: number): number {
  if (sinUp <= 0) return 0;
  const H = gasScaleM(a, gravity), thin = Math.exp(-Math.max(h, 0) / H), dust = dustAt(Math.max(h, 0), H), ways = 1 + 1 / (sinUp + 0.025);
  const over = channels(a, gravity, bands).map(c => { const gas = c.gas * H * thin, all = gas + c.dust * H * dust; return LEAST * gas * Math.exp(-all * ways) * suns * PC_AU ** 2 / (GALAXY / (4 * Math.PI)) / (4 * Math.PI); });
  return over.length ? Math.min(...over) : 0;
}

/** Is it day where the eye is, so bright that nothing of the galaxy shows? */
export function outshone(f: BodyFrame, bands: Bands): boolean {
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  for (const [i, s] of f.order.entries()) {
    if (!s.air || !s.gravity) continue;
    const c = f.eyeKm[i]!, d = Math.hypot(...c), h = d * 1e3 - s.radiusM;
    // From higher up, some ways miss the air.
    if (h > gasScaleM(s.air, s.gravity)) continue;
    for (const [k, sun] of f.order.entries()) {
      if (sun.albedo !== undefined || sun.hole || sun.land || !(sun.temperatureK >= COOLEST)) continue;
      const to = f.eyeKm[k]!, r = Math.hypot(...to), sinUp = -dot(to, c) / r / d;
      // Something stands before it, or close by it: the sky may be dark.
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
