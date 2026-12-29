import { exp } from '../../../../core/math/det';
import { gasScaleM } from '../../../../core/physics/matter/gas-scale';
import { airOf, molar, nitrogen, wet, type Planet } from './record';

// source: gas.takenAt, vapour column in kg/m² and scale height relative to well mixed dry air
export const vapourKgM2 = (p: Planet) => wet(p) ? 20 * exp(.062 * (Math.min(p.warmth, 330) - 288)) : 0;
export const vapourScaleM = (dryScaleM: number) => .27 * dryScaleM;

export function columnAt(p: Planet, heightM: number) {
  const air = airOf(p);
  if (!air) return;
  const scaleM = gasScaleM(air, p.gravity), waterM = vapourScaleM(scaleM);
  // source: hydrostatic isothermal column, H2O molar mass 0.018015 kg/mol
  const dry = p.pressure / (p.gravity * molar(p.gases) * scaleM);
  const water = vapourKgM2(p) / (.018015 * waterM);
  const ratio = water / dry * exp(-heightM * (1 / waterM - 1 / scaleM));
  const share = 1 / (1 + ratio);
  return { pressurePa: p.pressure * exp(-heightM / scaleM), h2o: ratio * share, n2: nitrogen(p.gases) * share,
    o2: (p.gases.o2 ?? 0) * share, co2: (p.gases.co2 ?? 0) * share, ch4: (p.gases.ch4 ?? 0) * share,
    so2: (p.gases.so2 ?? 0) * share, h2: (p.gases.h2 ?? 0) * share, he: (p.gases.he ?? 0) * share };
}
