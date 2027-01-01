import type { Kelvin, Kilograms, Metres, MetresPerSecond2, UnitInterval } from '../../units';

// source: Gold 1971, P = A h^2, as reviewed by Barrette 2015 (National Research Council Canada, "A review of guidelines on ice roads in Canada", Transportation Association of Canada): A = 3.5 kg/cm^2 is the lowest of Gold's values, for fresh water ice and loads of up to two hours. ESTIMATE for sea ice and for the ice of other liquids.
const BEARING_PA = 3.5e4 * 9.80665;
// source: ESTIMATE, under half cover the foot meets floes and leads and no sheet that shares the load.
const SHEET_SHARE = 0.5;

export function iceCarriesKg(thicknessM: Metres, coverShare: UnitInterval, gravityMS2: MetresPerSecond2): Kilograms {
  return coverShare >= SHEET_SHARE && gravityMS2 > 0 ? BEARING_PA * thicknessM * thicknessM / gravityMS2 : 0;
}

// source: a 2021 comparison of winter footwear (Int. J. Environ. Res. Public Health 18, 405): on wet ice at -1.5 C boots held 0.03 to 0.07, and on dry ice at -5.5 C all but two of them stayed under 0.12; ESTIMATE, a line between the two warmths
const WET_GRIP = 0.05, WET_K = 271.65, DRY_GRIP = 0.12, DRY_K = 267.65;
export const iceGrip = (surfaceK: Kelvin): number =>
  DRY_GRIP + (WET_GRIP - DRY_GRIP) * Math.min(1, Math.max(0, (surfaceK - DRY_K) / (WET_K - DRY_K)));
