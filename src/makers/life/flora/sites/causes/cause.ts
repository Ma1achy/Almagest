// source: cloud/living-places cause.ts
import * as det from '../../../../../core/math/det';
import { sat, smooth, mix } from '../../kit';
import type { Species } from '../../growth/grow';

type Celsius = number;
type Years = number;
type UnitShare = number;
type MetresPerSecond = number;
type Degrees = number;
type Metres = number;
export interface Cause {
  T: Celsius;
  swing: Celsius;
  wet: UnitShare;
  soil: UnitShare;
  age: Years;
  fire?: Years;
  burnt?: Years;
  graze?: UnitShare;
  wind?: MetresPerSecond;
  to?: Degrees;
  salt?: UnitShare;
}
export const grow = (c: Cause): number => c.T + 0.32 * c.swing;
/** Share of the ground crowns may close over, from warmth and water: the tree line near 6.4 C of the growing season (Korner and Paulsen, SEARCH), closure of savanna from about 650 mm (Sankaran 2005, SEARCH; here wet 0.42). */
export function closure(c: Cause): number { const warm = smooth(5.4, 8.6, grow(c)), water = det.pow(smooth(0.06, 0.44, c.wet), 1.15), burn = c.fire ? smooth(1, 26, c.fire) * 0.5 + 0.5 : 1; return sat(0.96 * warm * water * smooth(0.03, 0.3, c.soil) * burn * (1 - 0.3 * (c.graze ?? 0) * smooth(0.5, 0.2, c.wet))); }

// source: Reineke SDI (lodgepole 684, subalpine fir 1028/ha); ESTIMATE 500–1100
export const sdi = (S: Species): number => 480 + 560 * S.niche.shade;
/** Trunks a hectare at mean width D (m) and share of fullness f. Slope -1.605 (Reineke 1933; SEARCH). */
export const trunks = (S: Species, D: number, f: number): number => sdi(S) * f * det.pow((25 / (100 * D)), 1.605);
export const width = (S: Species, t: number): number => { const slow = 45 + 65 * S.niche.shade + 26 * S.D; return 1 - det.exp(-(det.pow((t / slow), 1.15))); };

export interface Canopy {   n: number;   size: number; spread: number;   gaps: number }
export function canopy(c: Cause, S: Species): Canopy {
  const f = closure(c), size = Math.max(0.03, width(S, c.age)), old = smooth(110, 260, c.age);
  const R = S.R * det.pow(Math.min(1, size), 0.7) * mix(1, 0.62, f), room = 1e4 * -det.log(1 - Math.min(0.97, f)) / (Math.PI * R * R), n = Math.min(trunks(S, S.D * size, S.form === 'whorl' ? 0.62 : S.form === 'palm' ? 0.2 : mix(0.50, 0.20, smooth(0.65, 1.6, S.D * size))), room);
  return { n, size, spread: mix(0.14, 0.34, old), gaps: old * 0.09 + 0.015 };
}
/** Dead wood, m3 a hectare: living volume times yearly death over yearly rot (steady state), rot faster where warm and moist. Old beech reserves hold 130 in the mean, 25 to 45 % standing (Christensen 2005, SEARCH). */
export function dead(c: Cause, S: Species): { live: number; dead: number; standing: number; rot: number } {
  const k = canopy(c, S), D = S.D * k.size, H = S.H * Math.min(1, det.pow(k.size, 0.5)), live = k.n * 0.785 * D * D * H * 0.45, rot = 0.030 * det.pow2(((c.T - 10) / 10)) * mix(0.35, 1, smooth(0.15, 0.5, c.wet)) * mix(1, 0.45, smooth(0.8, 1, c.wet)), die = mix(0.004, 0.0075, smooth(80, 220, c.age));
  const fire = c.burnt !== undefined ? live * 1.2 * det.exp(-rot * c.burnt) : 0; return { live, dead: live * die / rot * smooth(20, 160, c.age) + fire, standing: c.burnt !== undefined ? det.exp(-c.burnt / 13) : mix(0.25, 0.45, smooth(8, 0, c.T)), rot };
}
// source: South America tropical litterfall 8.6 t/ha/yr (kg/m^2 dry)
export function litterMass(c: Cause): number { const f = closure(c), fall = 0.86 * f * det.pow(smooth(-4, 25, c.T), 0.6) * mix(0.6, 1, c.wet), k = 0.30 * det.pow(2.4, ((c.T - 8) / 10)) * mix(0.4, 1, smooth(0.1, 0.5, c.wet)); return Math.min(6, fall / k); }
export const leafArea = (c: Cause, S: Species, low = 0.6): number => S.lai * closure(c) * 0.72 + low * (1 - 0.6 * closure(c));
export const reach = (S: Species): Metres => S.niche.shade > 0.6 ? 11 : S.D > 0.9 ? 15 : S.form === 'column' ? 9 : 22;
export { smooth, sat, mix };
