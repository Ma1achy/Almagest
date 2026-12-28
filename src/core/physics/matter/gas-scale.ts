import { gasConstantJMolK } from '../constants';
export const gasScaleM = ({ temperatureK, molarKg }: { temperatureK: number; molarKg: number }, gravityMS2: number) => pressurePerDensityM2S2(temperatureK, molarKg) / gravityMS2;

// source: ideal gas equation p/ρ = RT/M and Newton–Laplace c² = γp/ρ, γ = 1 for isothermal waves.
export const pressurePerDensityM2S2 = (temperatureK: number, molarKg: number): number =>
  gasConstantJMolK * temperatureK / molarKg;

export const gasSoundMS = (heatRatio: number, pressurePerDensityM2S2: number): number =>
  Math.sqrt(heatRatio * pressurePerDensityM2S2);

// source: equipartition for a diatomic molecule with frozen vibration.
export const diatomicHeatRatio = 7 / 5;
