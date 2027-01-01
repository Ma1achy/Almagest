import { cbrt, exp, log } from '../../math/det.ts';
import { PHASE_DENSITIES_KG_M3 } from './substances/tables/phase-density.ts';

// source: CRC Handbook, carbon dioxide triple point and heat of sublimation.
export const carbonDioxideIce = { triplePressurePa: 5.18e5, triplePointK: 216.58, latentHeatJKg: 5.71e5, gasConstantJKgK: 188.9 };

export interface VapourRecord {
  readonly frost?: { readonly traceLimit?: number; readonly mesosphericIce?: boolean } & (
    { readonly substance: string } | { readonly densityKgM3: number }
  );
  readonly name: string;
  readonly normalBoilingK?: number;
  readonly triplePointK: number;
  readonly triplePressurePa: number;
  readonly latentHeatJKg: number;
  readonly gasConstantJKgK: number;
  readonly liquidDensityKgM3: number;
  readonly refractiveIndex: number;
}

// source: CRC Handbook of Chemistry and Physics; whole-weather state.rs
export const WATER_VAPOUR: VapourRecord = {
  name: 'water',
  // source: ESTIMATE cold trap in a wet atmosphere, 3–6 ppmv lower stratospheric water (SPARC WAVAS).
  frost: { substance: 'clear ice', traceLimit: 5e-6, mesosphericIce: true },
  triplePointK: 273.16,
  triplePressurePa: 611.657,
  latentHeatJKg: 2.501e6,
  gasConstantJKgK: 461.5,
  liquidDensityKgM3: 1000,
  refractiveIndex: 1.333,
};

// source: NIST WebBook; whole-weather state.rs (Titan methane)
export const METHANE_VAPOUR: VapourRecord & { readonly normalBoilingK: number } = {
  name: 'methane',
  frost: { densityKgM3: PHASE_DENSITIES_KG_M3.methaneIce },
  normalBoilingK: 111.7,
  triplePointK: 90.69,
  triplePressurePa: 11696,
  latentHeatJKg: 5.1e5,
  gasConstantJKgK: 518.3,
  liquidDensityKgM3: 450,
  refractiveIndex: 1.29,
};

// source: NIST WebBook; whole-weather state.rs
export const AMMONIA_VAPOUR: VapourRecord & { readonly normalBoilingK: number } = {
  name: 'ammonia',
  frost: { densityKgM3: PHASE_DENSITIES_KG_M3.ammoniaIce },
  normalBoilingK: 239.8,
  triplePointK: 195.4,
  triplePressurePa: 6060,
  latentHeatJKg: 1.37e6,
  gasConstantJKgK: 488.2,
  liquidDensityKgM3: 680,
  refractiveIndex: 1.33,
};

// source: Visscher, Lodders & Fegley (2010) silicate condensation on hot giants
export const SILICATE_VAPOUR: VapourRecord = {
  name: 'silicate',
  triplePointK: 1650,
  triplePressurePa: 100,
  latentHeatJKg: 5.2e6,
  gasConstantJKgK: 138,
  liquidDensityKgM3: 2800,
  refractiveIndex: 1.65,
};

// source: Murphy & Koop 2005 eqs. 7 and 10, over ice and supercooled liquid respectively.
function icePa(t: number) {
  return exp(9.550426 - 5723.265 / t + 3.53068 * log(t) - 0.00728332 * t);
}

function supercooledPa(t: number) {
  const x = exp(0.083 * (t - 218.8));
  const blend = (x - 1.0) / (x + 1.0);
  return exp(54.842763 - 6763.22 / t - 4.210 * log(t) + 0.000367 * t
    + blend * (53.878 - 1331.22 / t - 9.44523 * log(t) + 0.014025 * t));
}

// source: IAPWS 1992 supplementary release on saturation properties of ordinary water, eq. 1.
export const criticalWaterK = 647.096;
export const criticalWaterPa = 22064000;
function liquidPa(t: number) {
  const a = 1.0 - t / criticalWaterK;
  const root = Math.sqrt(a);
  const cube = a * a * a;
  const series = a * (-7.85951783 + 1.84408259 * root)
    + cube * (-11.7866497 + 22.6807411 * root - 15.9618719 * a + 1.80122502 * cube * a * root);
  return criticalWaterPa * exp(criticalWaterK / t * series);
}

export function waterPressurePa(temperatureK: number, ice = false) {
  if (temperatureK <= 0) return 0;
  if (temperatureK < WATER_VAPOUR.triplePointK) return ice ? icePa(temperatureK) : supercooledPa(temperatureK);
  return liquidPa(Math.min(temperatureK, criticalWaterK));
}

export function waterTemperatureK(pressurePa: number) {
  let low = 0, high = criticalWaterK;
  if (pressurePa <= 0) return 0;
  if (pressurePa >= criticalWaterPa) return high;
  while (high - low > 1e-8) {
    const mid = (low + high) / 2;
    if (waterPressurePa(mid) < pressurePa) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export const saturatedWaterKgM3 = (temperatureK: number, ice = false) =>
  waterPressurePa(temperatureK, ice) / (WATER_VAPOUR.gasConstantJKgK * temperatureK);

const EPS_CBRT = cbrt(Number.EPSILON);

// source: Centred derivative, step proportional to the cube root of machine epsilon.
export function pressureSlopePaK(temperatureK: number) {
  const stepK = temperatureK * EPS_CBRT;
  return (waterPressurePa(temperatureK + stepK) - waterPressurePa(temperatureK - stepK)) / (2 * stepK);
}

// source: Priestley & Taylor 1972 equilibrium evaporation (1.26 factor), the part of the heat of the light that goes into vapour where water is not short; 66 Pa/K at one bar
export function vapourShare(kelvin: number, pressurePa: number): number {
  const slope = pressureSlopePaK(kelvin);
  return 1.26 * slope / Math.max(slope + 66 * (pressurePa / 101325), 1e-6);
}

// source: integrated Clausius–Clapeyron. Fit the effective L/R through triple and normal boiling points when both are known.
export function vapourSlopeK(vapour: VapourRecord) {
  return vapour.normalBoilingK === undefined ? vapour.latentHeatJKg / vapour.gasConstantJKgK
    : log(101325 / vapour.triplePressurePa) / (1 / vapour.triplePointK - 1 / vapour.normalBoilingK);
}

export function constantHeatK(pressurePa: number, referencePa: number, referenceK: number, slopeK: number): number {
  if (pressurePa <= 0.0) { return 0.0; }
  const inverse = 1.0 / referenceK - log(pressurePa / referencePa) / slopeK;
  if (inverse <= 0.0) { return Infinity; }
  return 1.0 / inverse;
}

export function saturationTemperatureK(vapour: VapourRecord, pressurePa: number) {
  if (vapour.name === WATER_VAPOUR.name) return waterTemperatureK(pressurePa);
  return constantHeatK(pressurePa, vapour.triplePressurePa, vapour.triplePointK, vapourSlopeK(vapour));
}

// source: whole-weather estimate for sublimation Ls/Lv = 1.133.
export function constantHeatPa(temperatureK: number, referencePa: number, referenceK: number, slopeK: number, ice: boolean): number {
  const latentK = (ice ? 1.133 : 1.0) * slopeK;
  const exponent = latentK * (1.0 / referenceK - 1.0 / Math.max(temperatureK, 20.0));
  return referencePa * exp(Math.min(25.0, Math.max(-60.0, exponent)));
}

export function saturationVapourPressurePa(vapour: VapourRecord, temperatureK: number, ice = false): number {
  if (vapour.name === WATER_VAPOUR.name) return waterPressurePa(temperatureK, ice);
  return constantHeatPa(temperatureK, vapour.triplePressurePa, vapour.triplePointK, vapourSlopeK(vapour), ice);
}

export const iceSaturationVapourPressurePa = (vapour: VapourRecord, temperatureK: number) =>
  saturationVapourPressurePa(vapour, temperatureK, true);

// source: Flannery 1984, Hwang & Frierson 2010, moist static heat capacity cp + L rh dq/dT for terrestrial air.
export function moistCapacityRatio(temperatureK: number, pressurePa: number, cpJKgK: number, relativeHumidity: number) {
  const vapourPa = Math.min(waterPressurePa(temperatureK), 0.9 * pressurePa);
  const dryPa = pressurePa - vapourPa;
  const mixingSlopePerK = 0.622 * pressurePa * pressureSlopePaK(temperatureK) / (dryPa * dryPa);
  return 1 + WATER_VAPOUR.latentHeatJKg / cpJKgK * relativeHumidity * mixingSlopePerK;
}
