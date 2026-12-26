import { pow } from '../det';
import { type Chance, clamp, S, ten } from './chance';
import type { Spec } from './record';

export const variableSystem = (s: Spec) => s.dead || s.crowd !== undefined || s.planets !== undefined ||
  s.wet !== undefined || s.giants !== undefined || s.multiples !== undefined;

// source: makeStars, Raghavan and others (2010). Multiplicity rises with the primary's mass.
export function starCount(c: Chance, massSolar: number, multiples = 1): number {
  const u = c.u(S.stars, 0, 0);
  const more = Math.min(1, clamp(.46 * pow(massSolar, .45), .2, .9) * multiples);
  if (u < 1 - more) return 1;
  const k = (u - (1 - more)) / more;
  return k < .74 ? 2 : k < .93 ? 3 : k < .975 ? 4 : k < .99 ? 5 : 6;
}

// source: planet-discs-3, calibrated to Fulton and others (2021) at 2 to 8 AU.
export function giantChances(massSolar: number, metalsDex: number, often: number) {
  const enrichment = ten(1.7 * metalsDex);
  const hot = .0055 * enrichment * Math.min(massSolar, 1.2) * often;
  const mass = .167 * pow(Math.min(massSolar, 2), 1.1) * (massSolar < 2 ? 1 : pow(massSolar / 2, -1.5));
  return { hot, cold: clamp(mass * enrichment * often, 0, .85) };
}
