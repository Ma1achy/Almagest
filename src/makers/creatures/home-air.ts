import { AIRS, heat, rho } from '../fauna/aloft/air';
import { KINDS as ALOFT_KINDS } from '../fauna/aloft/kinds';
import { niches } from '../fauna/aloft/place';
import { GIANT, SKIES } from '../fauna/aloft/worlds';
import type { WorldLimitsInput } from './growth/types';

const PA_PER_BAR = 1e5, SEA_KG_M3 = 1025;
export const IN_THE_SEA: Partial<WorldLimitsInput> = { medium: 'water', airDensityKgM3: SEA_KG_M3, waterShare: 1 };

export function airOfAloft(kind: string): Partial<WorldLimitsInput> | undefined {
  const world = ALOFT_KINDS[kind]?.world ?? '', sky = SKIES[world], air = AIRS[sky?.air ?? (world === 'tarn' ? GIANT.tarn.air : '')];
  if (!air) return undefined;
  const bar = niches(air, { imaginedLife: true })[0]?.p ?? air.p0;
  return { gravityMS2: air.g, pressurePa: bar * PA_PER_BAR, airDensityKgM3: rho(air, bar), temperatureK: heat(air, bar), oxygenShare: sky?.mix.O2 ?? 0, waterShare: 0, ...air.star > 0 && { starTempK: air.star }, lightFluxWM2: air.flux, risingMS: air.rise };
}
