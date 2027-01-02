import { spinWay } from '../../../../core/physics/orbits/period';
import { gasConstantJMolK } from '../../../../core/physics/constants';
import { nitrogen, type Gases } from '../sea';
import {
  EARTH_YEAR_S,
  STEFAN_WM2K4,
  TAU,
  clamp,
  exp,
  pressureOpticalScale,
} from './math';
import type { ClimateSky } from './sky';

export interface ClimateRecord {
  sky: ClimateSky;
  radiusM: number;
  gravityMS2: number;
  pressurePa: number;
  heatCapacityJKgK: number;
  gasConstantJKgK: number;
  lapseKM: number;
  warmth: { greenhouse: number } | { meanSeaLevelK: number };
  hasWater: boolean;
  life: boolean;
}

export interface PlanetLike {
  gravity: number;
  warmth: number;
  pressure: number;
  gases: Gases;
  day: number;
  tilt: number;
  still?: boolean;
  past?: { star: number; light: number };
  sky?: ClimateSky;
}

export interface PlanetLaws {
  lapseKM: number;
  hasWater: boolean;
}

// source: universal gas constant, CODATA 2018 (J mol^-1 K^-1)
const R_UNIVERSAL = gasConstantJMolK;
// source: total solar irradiance, IAU 2015 resolution B3 (W/m^2)
const SUN_AT_EARTH_WM2 = 1361;
// source: effective temperature of the Sun, IAU 2015 resolution B3 (K)
const SUN_TEFF_K = 5772;

export function airProperties(gases: Gases): { gasConstantJKgK: number; heatCapacityJKgK: number } {
  const n2 = Math.max(0, nitrogen(gases));
  const co2 = gases.co2 ?? 0, o2 = gases.o2 ?? 0, ch4 = gases.ch4 ?? 0;
  const h2 = gases.h2 ?? 0, he = gases.he ?? 0, so2 = gases.so2 ?? 0;
  // source: IUPAC molar masses (kg/mol) and NIST ideal-gas cp at 300 K (J/(kg K))
  const mN2 = 0.028013 * n2, mCo2 = 0.04401 * co2, mO2 = 0.031999 * o2;
  const mCh4 = 0.016043 * ch4, mH2 = 0.002016 * h2, mHe = 0.004003 * he, mSo2 = 0.064066 * so2;
  const mAr = 0.039948 * (gases.ar ?? 0), mCo = 0.02801 * (gases.co ?? 0);
  const molarKgMol = Math.max(1e-3, mN2 + mCo2 + mO2 + mCh4 + mH2 + mHe + mSo2 + mAr + mCo);
  const cpMass =
    mN2 * 1040 + mCo2 * 844 + mO2 * 918 + mCh4 * 2220 + mH2 * 14300 + mHe * 5193 + mSo2 * 640 + mAr * 520 + mCo * 1040;
  return {
    gasConstantJKgK: R_UNIVERSAL / molarKgMol,
    heatCapacityJKgK: clamp(cpMass / molarKgMol, 400, 15000),
  };
}

export function spinRadS(r: ClimateRecord): number {
  return TAU / Math.abs(r.sky.locked ? r.sky.yearS : r.sky.spinS);
}

export function hasSeasonalOrbit(sky: ClimateSky): boolean {
  return !sky.locked || sky.eccentricity > 1e-3;
}

export function spanS(r: ClimateRecord): number {
  return hasSeasonalOrbit(r.sky) ? r.sky.yearS : EARTH_YEAR_S;
}

export function airDensityKgM3(r: ClimateRecord, refK = 285): number {
  return r.pressurePa / (r.gasConstantJKgK * Math.max(refK, 60));
}

// source: Planck near-IR share for snow/ice albedo under F-M stars (photoreal/tools/objects/planet-climate/src/record.rs)
export function redness(r: ClimateRecord): number {
  let s = 0, w = 0;
  for (const sun of r.sky.suns) {
    s += sun.fluxWm2 * clamp((SUN_TEFF_K - sun.teffK) / 2800, -0.3, 1);
    w += sun.fluxWm2;
  }
  return w > 0 ? s / w : 0;
}

// source: grey-layer OLR inversion matching tau = 0.883 * green * exp(0.012*(T - 288)) * pScale
export function greenhouseFromWarmth(fluxWm2: number, warmthK: number, pressurePa: number, albedo: number): number {
  const pScale = pressureOpticalScale(pressurePa);
  if (pScale <= 1e-4 || fluxWm2 <= 1e-3) return 0;
  const absorbed = 0.25 * fluxWm2 * (1 - albedo);
  const t = clamp(warmthK, 60, 1200);
  const needTau = Math.max(0, (STEFAN_WM2K4 * t * t * t * t / absorbed - 1) / 0.75);
  return clamp(needTau / (0.883 * exp(clamp(0.012 * (t - 288), -4, 4)) * pScale), 0, 40);
}

function skyOfSetPlanet(planet: PlanetLike): ClimateSky {
  const locked = !!planet.still, spinS = Math.abs(planet.day);
  const warm = Math.max(planet.warmth, 60) / 288;
  const light = planet.past?.light || warm * warm * warm * warm;
  return {
    yearS: locked ? spinS : EARTH_YEAR_S,
    spinS,
    spinWay: spinWay(planet.day),
    locked,
    tiltRad: planet.tilt,
    eccentricity: 0,
    perihelionTurn: 0,
    yearTurn0: 0,
    noonTurn0: 0,
    suns: [{ fluxWm2: light * SUN_AT_EARTH_WM2, teffK: planet.past?.star ?? SUN_TEFF_K, companion: false }],
  };
}

export function climateRecordFromPlanet(planet: PlanetLike, radiusM: number, laws: PlanetLaws): ClimateRecord {
  const air = airProperties(planet.gases);
  return {
    sky: planet.sky ?? skyOfSetPlanet(planet),
    radiusM,
    gravityMS2: planet.gravity,
    pressurePa: planet.pressure,
    ...air,
    lapseKM: laws.lapseKM,
    warmth: { meanSeaLevelK: planet.warmth },
    hasWater: laws.hasWater,
    life: laws.hasWater && (planet.gases.o2 ?? 0) > 1e-3,
  };
}
