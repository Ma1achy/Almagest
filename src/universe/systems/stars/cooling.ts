import * as det from '../../../core/math/det';
import { temperatureKFromLR } from '../../../core/physics/light/stellar';

// source: Draper 1847, a body begins to glow where the eye can see at 798 K
export const DRAPER_K = 798;

export interface WhiteDwarf { readonly radiusSuns: number; readonly luminositySuns: number; readonly temperatureK: number; readonly black: boolean }

// source: Nauenberg 1972, mass and radius of a white dwarf; Mestel 1952 cooling; the fit of remnant.ts
export function whiteDwarf(massSuns: number, sinceGyr: number): WhiteDwarf {
  const x = det.pow(massSuns / 1.454, 2 / 3), radiusSuns = .01125 * Math.sqrt(Math.max(1e-6, 1 / x - x));
  const luminositySuns = det.pow(.0088 * det.pow(massSuns, 5 / 7) / sinceGyr, 1.4), temperatureK = Math.min(1e5, temperatureKFromLR(luminositySuns, radiusSuns));
  return { radiusSuns, luminositySuns, temperatureK, black: temperatureK < DRAPER_K };
}

export function blackAfterGyr(massSuns: number): number {
  let low = 1, high = 1e9;
  for (let i = 0; i < 80; i++) { const middle = Math.sqrt(low * high); if (whiteDwarf(massSuns, middle).black) high = middle; else low = middle; }
  return high;
}
