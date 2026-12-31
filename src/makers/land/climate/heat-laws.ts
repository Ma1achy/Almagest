import { moistCapacityRatio, pressureSlopePaK, WATER_VAPOUR } from '../../../core/physics/matter/vapour';
import { EARTH_CP_JKGK, EARTH_OMEGA_RADS, EARTH_PRESSURE_PA, STEFAN_WM2K4, clamp, exp } from './math';
import { spinRadS, type ClimateRecord } from './record';

// source: latent heat of vaporisation of water, J/kg
export const LATENT_VAPOUR_JKG = WATER_VAPOUR.latentHeatJKg;
// source: Priestley & Taylor 1972 equilibrium evaporation (1.26 factor), the part of the heat of the light that goes into vapour where water is not short; 66 Pa/K at one bar
export function vapourShare(kelvin: number, pressurePa: number): number {
  const slope = pressureSlopePaK(kelvin);
  return 1.26 * slope / Math.max(slope + 66 * (pressurePa / EARTH_PRESSURE_PA), 1e-6);
}
// source: relative humidity of the marine boundary layer, Held & Soden 2000
const AIR_HUMIDITY = 0.8;
// source: the largest gain before the air is steam alone and the grey law no longer holds
const MOIST_MOST = 40;
const EARTH_MEAN_K = 288;

// source: Williams & Kasting 1997 meridional heat diffusion scaled with pressure, cp, and spin
export function spreadWm2K(r: ClimateRecord, sinLat: number, kelvin: number): number {
  const spin = Math.max(spinRadS(r) / EARTH_OMEGA_RADS, 0.02);
  const pNorm = Math.min(r.pressurePa / EARTH_PRESSURE_PA, 12);
  const base = 0.42 * pNorm * (r.heatCapacityJKgK / EARTH_CP_JKGK) * clamp(1 / spin, 0.25, 5);
  const moist = r.hasWater && r.pressurePa > 0
    ? Math.min(moistCapacityRatio(kelvin, r.pressurePa, r.heatCapacityJKgK, AIR_HUMIDITY) / EARTH_CARRY, MOIST_MOST) : 1;
  return base * (0.65 + 0.75 * (1 - sinLat * sinLat)) * moist;
}
const EARTH_CARRY = moistCapacityRatio(EARTH_MEAN_K, EARTH_PRESSURE_PA, EARTH_CP_JKGK, AIR_HUMIDITY);

// source: grey layer whose loss lies within 2 W/m^2 of 203.3 + 2.09 (T - 273.15) on the Earth (North et al. 1981)
const DEEPER_BY_K = 0.012;
export const greyDepth = (greenhouse: number, pScale: number, kelvin: number): number =>
  0.883 * greenhouse * exp(clamp(DEEPER_BY_K * (kelvin - 288), -6, 6)) * pScale;
export const lostWm2 = (depth: number, kelvin: number): number => { const k2 = kelvin * kelvin; return STEFAN_WM2K4 * k2 * k2 / (1 + 0.75 * depth); };
export const lostSlope = (depth: number, kelvin: number): number =>
  lostWm2(depth, kelvin) * (4 / kelvin - 0.75 * DEEPER_BY_K * depth / (1 + 0.75 * depth));
