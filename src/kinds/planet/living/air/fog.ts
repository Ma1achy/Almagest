/**
 * Fog: air cooled to its dew point, by the climate, the clock and the land; no noise of its own.
 * On land, clear nights cool the air near the ground; it is heavy, runs into hollows and lies there with a level top (planet-clouds, fog.rs: some 5 to 14 m of cold
 * air an hour). Over a cold current warm damp air is cooled from below, by day as well; it lies as deep as the sea is cold, and low coasts have it, capes stand out.
 */
import { add, clamp, cross, sat, scale, smooth, unit } from '../../../../makers/land/noise';
import type { V3 } from '../../../../core/light/sunlight';
import { A, eastOf, readAt, type Globe } from '../globe';
import type { LandUnder } from '../ground/under';

/** The sun over the ground by the clock: longitude where it stood at hour 0, and its height over the equator, radians. */
export interface SunWay { noon: number; high: number; /** Radians an hour that it moves to growing longitudes; 0 where it stands. */ turn: number }
/** Longer than this no night makes more of anything, h. */
const LONG = 14;
/** Hours since the sun set, or 0 by day; hours since it rose, or Infinity by night; how long the night before was. */
export function nightAt(d: V3, way: SunWay, hours: number): { dark: number; risen: number; night: number } {
  const turn = 2 * Math.PI, inDay = way.turn ? turn / Math.abs(way.turn) : Infinity, lat = Math.asin(clamp(d[2], -1, 1));
  // How far round from the sun: over 0 where it is afternoon.
  let a = Math.atan2(d[1], d[0]) - way.noon - way.turn * hours; a -= turn * Math.round(a / turn); if (way.turn > 0) a = -a;
  const half = Math.acos(clamp(-Math.tan(clamp(lat, -1.5, 1.5)) * Math.tan(way.high), -1, 1)), night = (turn - 2 * half) / turn * inDay;
  if (!way.turn) return Math.abs(a) < half ? { dark: 0, risen: LONG, night: 0 } : { dark: LONG, risen: Infinity, night: LONG };
  if (Math.abs(a) < half) return { dark: 0, risen: (a + half) / turn * inDay, night };
  return { dark: (a > 0 ? a - half : a + turn - half) / turn * inDay, risen: Infinity, night };
}
/** K that a clear night has taken from the air near the ground after so many hours. */
export const cooled = (hours: number) => 9 * (1 - Math.exp(-hours / 4));
/** K between warmth and dew point: a fifth of the percent that is missing (Lawrence 2005). */
export const toDew = (moist: number) => 20 * (1 - moist);

/** Base and top over the sea, km; depth of cloud, 1/km, 0 for none. */
export interface Fog { base: number; top: number; thick: number }
/** 1 on wide level land, 0 on the side of a range: there the cold air runs off and gathers at the foot. */
function stays(under: LandUnder, d: V3, grainKm: number): number {
  const E = eastOf(d), M = cross(d, E), a = 1.5 * grainKm / under.radiusKm, h = (e: number, m: number) => under.height(unit(add(d, add(scale(E, e * a), scale(M, m * a)))), grainKm);
  return smooth(0.045, 0.015, Math.hypot(h(1, 0) - h(-1, 0), h(0, 1) - h(0, -1)) / (3 * grainKm));
}
const NONE: Fog = { base: 0, top: 0, thick: 0 };
export function fogAt(g: Globe, under: LandUnder, way: SunWay, hours: number, d: V3, texelKm: number): Fog {
  const moist = readAt(g.moist, A, d), chill = -readAt(g.flows, A, d), low = under.height(d, texelKm), { dark, risen, night } = nightAt(d, way, hours);
  let top = 0, thick = 0;
  // Over the cold current, and where low land lies behind its shore; the sun on the land eats it from below.
  const cold = smooth(2, 5.5, chill) * smooth(0.5, 0.75, moist);
  if (cold > 0) { // By day the sun warms its top as well: it lies lower and lets light through, and is whole again after dark.
    const noonish = risen === Infinity ? 0 : smooth(1.5, 5, risen) * (way.turn ? smooth(0, 3, 2 * Math.PI / Math.abs(way.turn) - night - risen) : 1), S = (0.06 + 0.2 * cold) * (1 - 0.35 * noonish), eaten = low > 0 ? 1 - smooth(1, 4, Math.min(risen, 12)) : 1 - 0.6 * noonish * (1 - 0.5 * cold), deep = S - Math.max(low, 0); if (deep > 0) { top = S; thick = 24 * cold * eaten * smooth(0, 0.05, deep); } }
  if (low > 0) {
    // As cold as the night so far has made it; after sunrise what the whole night made, less as the sun climbs.
    const long = Math.min(dark > 0 ? dark : night, LONG), left = dark > 0 ? 1 : 1 - smooth(0.7, 3.5, risen), clear = 1 - 0.8 * sat(readAt(g.decks, A, d) + 0.5 * readAt(g.heaps, A, d));
    const short = cooled(long) * clear - toDew(moist), wet = left * smooth(0, 2.5, short);
    if (wet > 0) {
      // The level top: the land as it is without its own valleys, less what is missing to fill them.
      const grain = Math.max(3.5, 2 * texelKm), wide = under.height(d, grain), hollow = wide - low, made = 0.010 * long, S = Math.min(wide - 0.35 * Math.max(hollow, 0) + 0.3 * made, low + 6 * made), deep = S - low, k = 26 * wet * smooth(0.012, 0.05, deep) * stays(under, d, grain);
      if (k > thick) { top = S; thick = k; }
    }
  }
  // Its foot is in the ground: the ground that is drawn is finer than this.
  return thick > 0.05 ? { base: Math.max(low, 0) - 0.08, top, thick } : NONE;
}
