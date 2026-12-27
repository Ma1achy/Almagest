import { EARTH_CP_JKGK, EARTH_OMEGA_RADS, EARTH_PRESSURE_PA, STEFAN_WM2K4, clamp, exp, qsatKgM3 } from './math';
import { spinRadS, type ClimateRecord } from './record';

// source: latent heat of vaporisation of water, J/kg
export const LATENT_VAPOUR_JKG = 2.5e6;
// source: relative humidity of the marine boundary layer, Held & Soden 2000
const AIR_HUMIDITY = 0.8;
// source: the largest gain before the air is steam alone and the grey law no longer holds
const MOIST_MOST = 40;
const EARTH_MEAN_K = 288;
// source: specific gas constant of water vapour, J/(kg K)
const VAPOUR_GAS_JKGK = 461.5;

// source: moist static energy over dry, cp + L rh dq/dT, as heat is spread by eddies (Flannery 1984; Hwang & Frierson 2010), with Clausius and Clapeyron's de/dT
function moistCarry(kelvin: number, pressurePa: number, cpJKgK: number): number {
  const vapourPa = Math.min(qsatKgM3(kelvin) * VAPOUR_GAS_JKGK * kelvin, 0.9 * pressurePa), dryPa = pressurePa - vapourPa;
  const steeper = vapourPa * LATENT_VAPOUR_JKG / (VAPOUR_GAS_JKGK * kelvin * kelvin);
  return 1 + LATENT_VAPOUR_JKG / cpJKgK * AIR_HUMIDITY * 0.622 * pressurePa / (dryPa * dryPa) * steeper;
}

// source: Williams & Kasting 1997 meridional heat diffusion scaled with pressure, cp, and spin
export function spreadWm2K(r: ClimateRecord, sinLat: number, kelvin: number): number {
  const spin = Math.max(spinRadS(r) / EARTH_OMEGA_RADS, 0.02);
  const pNorm = Math.min(r.pressurePa / EARTH_PRESSURE_PA, 12);
  const base = 0.42 * pNorm * (r.heatCapacityJKgK / EARTH_CP_JKGK) * clamp(1 / spin, 0.25, 5);
  const moist = r.hasWater && r.pressurePa > 0
    ? Math.min(moistCarry(kelvin, r.pressurePa, r.heatCapacityJKgK) / EARTH_CARRY, MOIST_MOST) : 1;
  return base * (0.65 + 0.75 * (1 - sinLat * sinLat)) * moist;
}
const EARTH_CARRY = moistCarry(EARTH_MEAN_K, EARTH_PRESSURE_PA, EARTH_CP_JKGK);

// source: grey layer whose loss lies within 2 W/m^2 of 203.3 + 2.09 (T - 273.15) on the Earth (North et al. 1981)
const DEEPER_BY_K = 0.012;
export const greyDepth = (greenhouse: number, pScale: number, kelvin: number): number =>
  0.883 * greenhouse * exp(clamp(DEEPER_BY_K * (kelvin - 288), -6, 6)) * pScale;
export const lostWm2 = (depth: number, kelvin: number): number => STEFAN_WM2K4 * kelvin ** 4 / (1 + 0.75 * depth);
export const lostSlope = (depth: number, kelvin: number): number =>
  lostWm2(depth, kelvin) * (4 / kelvin - 0.75 * DEEPER_BY_K * depth / (1 + 0.75 * depth));
