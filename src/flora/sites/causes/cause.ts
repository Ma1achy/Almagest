/** living-places/cause.ts (cloud/living-places), as it was. */
// What a place is, as a few causes; and what stands there because of them. No biome is named here: a place says its climate, soil, light and past, and the numbers of a wood follow.
import { sat, smooth, mix } from '../../kit';
import type { TreeSpecies as Species } from '../../trees/types';

export interface Cause {
  /** Year's mean, C; warmest month less coldest, C. */ T: number; swing: number;
  /** Water the roots find, 0 dry .. 1 standing. */ wet: number;
  /** Depth of soil, 0 rock .. 1 deep. */ soil: number;
  /** Years since the last thing that felled or burnt everything. */ age: number;
  /** Years between fires; 0 where it never burns. Years since the last one, if it left charred wood. */ fire?: number; burnt?: number;
  /** Grazing and browsing, 0..1. */ graze?: number;
  /** Mean wind, m/s, and where it blows to, degrees from east. */ wind?: number; to?: number;
  /** Salt in the water, 0..1. */ salt?: number;
}
export const grow = (c: Cause): number => c.T + 0.32 * c.swing; // mean of the growing season, near enough: half the year around the warm month (DERIVED for a sine)
/** Share of the ground crowns may close over, from warmth and water: the tree line near 6.4 C of the growing season (Korner and Paulsen, SEARCH), closure of savanna from about 650 mm (Sankaran 2005, SEARCH; here wet 0.42). */
export function closure(c: Cause): number { const warm = smooth(5.4, 8.6, grow(c)), water = smooth(0.06, 0.44, c.wet) ** 1.15, burn = c.fire ? smooth(1, 26, c.fire) * 0.5 + 0.5 : 1; return sat(0.96 * warm * water * smooth(0.03, 0.3, c.soil) * burn * (1 - 0.3 * (c.graze ?? 0) * smooth(0.5, 0.2, c.wet))); }

/** Most trunks a hectare can hold when their mean width is 25 cm: Reineke's index. Shade-bearing kinds pack closer. Lodgepole 684, subalpine fir 1028 (277 and 416 an acre: SEARCH); others PRIOR within 500 .. 1100. */
export const sdi = (S: Species): number => 480 + 560 * S.niche.shade;
/** Trunks a hectare at mean width D (m) and share of fullness f. Slope -1.605 (Reineke 1933; SEARCH). */
export const trunks = (S: Species, D: number, f: number): number => sdi(S) * f * (25 / (100 * D)) ** 1.605;
/** Mean width of the canopy's trunks, as a share of a full-grown one, after t years. */
export const width = (S: Species, t: number): number => { const slow = 45 + 65 * S.niche.shade + 26 * S.D; return 1 - Math.exp(-((t / slow) ** 1.15)); };

export interface Canopy { /** trunks a hectare of canopy trees */ n: number; /** size as a share of a full-grown tree: mean and spread */ size: number; spread: number; /** share of ground in gaps, and gaps opened a year */ gaps: number }
export function canopy(c: Cause, S: Species): Canopy {
  const f = closure(c), size = Math.max(0.03, width(S, c.age)), old = smooth(110, 260, c.age);
  // crowns must also find room: open woods hold as many as their cover needs, closed ones as many as thinning lets live
  const R = S.R * Math.min(1, size) ** 0.7 * mix(1, 0.62, f), room = 1e4 * -Math.log(1 - Math.min(0.97, f)) / (Math.PI * R * R), n = Math.min(trunks(S, S.D * size, S.form === 'whorl' ? 0.62 : S.form === 'palm' ? 0.2 : mix(0.50, 0.20, smooth(0.65, 1.6, S.D * size))), room);
  return { n, size, spread: mix(0.14, 0.34, old), gaps: old * 0.09 + 0.015 };
}
/** Dead wood, m3 a hectare: living volume times yearly death over yearly rot (steady state), rot faster where warm and moist. Old beech reserves hold 130 in the mean, 25 to 45 % standing (Christensen 2005, SEARCH). */
export function dead(c: Cause, S: Species): { live: number; dead: number; standing: number; rot: number } {
  const k = canopy(c, S), D = S.D * k.size, H = S.H * Math.min(1, k.size ** 0.5), live = k.n * 0.785 * D * D * H * 0.45, rot = 0.030 * 2.0 ** ((c.T - 10) / 10) * mix(0.35, 1, smooth(0.15, 0.5, c.wet)) * mix(1, 0.45, smooth(0.8, 1, c.wet)), die = mix(0.004, 0.0075, smooth(80, 220, c.age));
  const fire = c.burnt !== undefined ? live * 1.2 * Math.exp(-rot * c.burnt) : 0; return { live, dead: live * die / rot * smooth(20, 160, c.age) + fire, standing: c.burnt !== undefined ? Math.exp(-c.burnt / 13) : mix(0.25, 0.45, smooth(8, 0, c.T)), rot };
}
/** Litter lying, kg/m2 dry: fall over rot. Tropical fall 8.6 t/ha/yr (SEARCH, South America). */
export function litterMass(c: Cause): number { const f = closure(c), fall = 0.86 * f * smooth(-4, 25, c.T) ** 0.6 * mix(0.6, 1, c.wet), k = 0.30 * 2.4 ** ((c.T - 8) / 10) * mix(0.4, 1, smooth(0.1, 0.5, c.wet)); return Math.min(6, fall / k); }
/** Leaf area over ground in full leaf: LAI of the trees times how much they cover, plus the ground layer's. */
export const leafArea = (c: Cause, S: Species, low = 0.6): number => S.lai * closure(c) * 0.72 + low * (1 - 0.6 * closure(c));
/** How wide a clump of offspring is, m: heavy seed falls near, wind carries light seed far. */
export const reach = (S: Species): number => S.niche.shade > 0.6 ? 11 : S.D > 0.9 ? 15 : S.form === 'column' ? 9 : 22;
export { smooth, sat, mix };
