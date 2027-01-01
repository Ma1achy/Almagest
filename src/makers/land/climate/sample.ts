import { dearSteps } from '../../../core/tape/dear';
import { atOnce } from '../../../core/workers/steps';
import { phase, rate, type Moment, type Rate } from '../../../universe/time/clock';
import { EARTH_DAY_S, EARTH_YEAR_S, TAU, atan2, clamp, cos, cross3, eastOf, mix, pow, sat } from '../../../universe/systems/air/climate/math';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { gridOf } from './grid';
import type { ClimateRecord } from '../../../universe/systems/air/climate/record';
import { riverSwellAt, routeRivers, type RiverNetwork } from './rivers';
import { noonTurnAt, share, sunHeightAt, type ClimateSky } from '../../../universe/systems/air/climate/sky';
import { solveClimateSteps } from './solve';
import { MONTHS, type ClimateSolution, type SolveOptions } from './solve/state';
import { CLIMATE_ZONES, classifyClimateZone, drynessIndex, type ClimateZoneName } from './zones';

export interface WorldClimate {
  readonly record: ClimateRecord;
  readonly solution: ClimateSolution;
  readonly rivers: RiverNetwork;
  readonly diurnalBaseAmpK: number;
}

export interface SeasonState {
  readonly yearTurn: number;
  readonly noonTurn: number;
  readonly longitudeRad: number;
  readonly sinDeclination: number;
}

export interface FinerMaps {
  readonly seaLevelKelvin: number;
  readonly annualRainMYr: number;
}

export interface ClimateSample {
  readonly kelvin: number;
  readonly monthKelvin: number;
  readonly seaLevelKelvin: number;
  readonly annualMeanKelvin: number;
  readonly warmestMonthKelvin: number;
  readonly coldestMonthKelvin: number;
  readonly rainMmDay: number;
  readonly rainMYr: number;
  readonly annualRainMYr: number;
  readonly annualRunoffMYr: number;
  readonly evapMmDay: number;
  readonly petMmDay: number;
  readonly dryness: number;
  readonly snowKgM2: number;
  readonly snowCover: number;
  readonly snowShare: number;
  readonly iceGrowthKgM2Yr: number;
  readonly glacierIce: number;
  readonly seaIce: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly windMS: Vector3;
  readonly windSpeedMS: number;
  readonly gust: number;
  readonly humidity: number;
  readonly soilWetness: number;
  readonly cloud: number;
  readonly heaps: number;
  readonly decks: number;
  readonly high: number;
  readonly sunlightWm2: number;
  readonly currentWarmingK: number;
  readonly riverSwell: number;
  readonly isSea: boolean;
  readonly zone: number;
  readonly zoneName: ClimateZoneName;
}

export interface ClimateMonthEntry {
  readonly kelvin: number;
  readonly rainMm: number;
  readonly wind: Vector3;
}

export interface BuildClimateOptions extends SolveOptions {
  riverN?: number;
}

export function* buildWorldClimateSteps(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: BuildClimateOptions = {},
): Generator<void, WorldClimate> {
  const solution = yield* solveClimateSteps(record, elevationM, options);
  const riverN = options.riverN ?? solution.cellsAFace;
  const riverGrid = gridOf(riverN);
  let riverHeight: Float32Array;
  if (riverN === solution.cellsAFace) {
    riverHeight = new Float32Array(riverGrid.c);
    for (let i = 0; i < riverGrid.c; i++) {
      riverHeight[i] = solution.seaMask[i]! > 0.5 ? -solution.seaDepthM[i]! : solution.heightM[i]!;
    }
  } else {
    riverHeight = new Float32Array(riverGrid.c);
    for (let i = 0; i < riverGrid.c; i++) {
      riverHeight[i] = elevationM([riverGrid.dir[3 * i]!, riverGrid.dir[3 * i + 1]!, riverGrid.dir[3 * i + 2]!]);
    }
  }
  yield;
  const rivers = routeRivers(solution, riverN, riverHeight);
  yield;
  // source: thermal-inertia diurnal swing scaling with air column mass (src/makers/land/terrain/history/world.ts)
  const colKgM2 = record.pressurePa / Math.max(record.gravityMS2, 0.2);
  const airDamp = 1 / (1 + pow(Math.max(colKgM2, 0) / 80, 0.55));
  const dayScale = Math.min(2.5, pow(Math.max(Math.abs(record.sky.spinS), 600) / EARTH_DAY_S, 0.35));
  return {
    record,
    solution,
    rivers,
    diurnalBaseAmpK: 120 * airDamp * dayScale,
  };
}

export const worldClimateSteps = (record: ClimateRecord, elevationM: (dir: Vector3) => number, options: BuildClimateOptions = {}): Generator<void, WorldClimate> =>
  dearSteps('climate over the ground', JSON.stringify([record, options]), buildWorldClimateSteps(record, elevationM, options));

export const buildWorldClimate = (...asked: Parameters<typeof worldClimateSteps>): WorldClimate => atOnce(worldClimateSteps(...asked));

const seasons = new WeakMap<ClimateSky, { moment: Moment; state: SeasonState }>();
const rates = new WeakMap<ClimateSky, { year: Rate; spin: Rate }>();

function ratesOf(sky: ClimateSky) {
  const had = rates.get(sky);
  if (had) return had;
  const made = { year: rate(sky.yearS), spin: rate(sky.spinS) };
  rates.set(sky, made);
  return made;
}

export function seasonStateAt(sky: ClimateSky, moment: Moment): SeasonState {
  const last = seasons.get(sky);
  if (last?.moment === moment) return last.state;
  const { year, spin } = ratesOf(sky);
  const yearTurn = share(phase(moment, year) + sky.yearTurn0), sun = sunHeightAt(sky, yearTurn);
  const noonTurn = noonTurnAt(sky, phase(moment, spin), sun.longitudeRad);
  const state = { yearTurn, noonTurn, longitudeRad: sun.longitudeRad, sinDeclination: sun.sinDeclination };
  seasons.set(sky, { moment, state });
  return state;
}

// source: warmest some two hours after noon, thermal lag of dry ground (Oke 1987)
const WARMEST_AFTER_NOON_RAD = 0.52;

const _idx = new Int32Array(4);
const _w = new Float64Array(4);

function read4(arr: Float32Array): number {
  return (
    arr[_idx[0]!]! * _w[0]! +
    arr[_idx[1]!]! * _w[1]! +
    arr[_idx[2]!]! * _w[2]! +
    arr[_idx[3]!]! * _w[3]!
  );
}

function readMonth(arrs: readonly Float32Array[], m0: number, m1: number, frac: number): number {
  const a0 = arrs[m0]!, a1 = arrs[m1]!;
  const v0 = a0[_idx[0]!]! * _w[0]! + a0[_idx[1]!]! * _w[1]! + a0[_idx[2]!]! * _w[2]! + a0[_idx[3]!]! * _w[3]!;
  if (frac === 0) return v0;
  const v1 = a1[_idx[0]!]! * _w[0]! + a1[_idx[1]!]! * _w[1]! + a1[_idx[2]!]! * _w[2]! + a1[_idx[3]!]! * _w[3]!;
  return v0 + (v1 - v0) * frac;
}

function soilMonth(sol: ClimateSolution, m0: number, m1: number, frac: number): number {
  let land = 0, wet = 0;
  for (let k = 0; k < 4; k++) {
    const i = _idx[k]!, w = sol.seaMask[i]! < 1 ? _w[k]! : 0;
    land += w;
    wet += w * (sol.soilWet[m0]![i]! * (1 - frac) + sol.soilWet[m1]![i]! * frac);
  }
  return land > 1e-6 ? sat(wet / land) : 1;
}

function finerBy(climate: WorldClimate, elevationM: number, finer: FinerMaps | undefined) {
  const { solution: sol, record } = climate;
  const finerK = finer ? finer.seaLevelKelvin - read4(sol.meanSeaLevelK) : 0;
  const climbK = finerK - record.lapseKM * (Math.max(0, elevationM) - read4(sol.heightM));
  const rainMYr = Math.max(0, read4(sol.annualRainMYr));
  return { finerK, climbK, moreRain: finer && rainMYr > 0 ? finer.annualRainMYr / rainMYr : 1 };
}

function sampleCore(
  climate: WorldClimate,
  dir: readonly number[],
  elevationM: number,
  at: { month: number } | SeasonState,
  finer: FinerMaps | undefined,
): ClimateSample {
  const sol = climate.solution, r = climate.record;
  const dx = dir[0]!, dy = dir[1]!, dz = dir[2]!;
  gridOf(sol.cellsAFace).four(dx, dy, dz, _idx, _w);

  let m0: number, m1: number, frac: number;
  if ('month' in at) {
    m0 = m1 = at.month;
    frac = 0;
  } else {
    const middle = at.yearTurn * MONTHS - 0.5, before = Math.floor(middle);
    m0 = (before + MONTHS) % MONTHS;
    m1 = (m0 + 1) % MONTHS;
    frac = middle - before;
  }

  const seaFrac = read4(sol.seaMask);
  const isSea = r.hasWater && elevationM <= 0 && seaFrac > 0.25;
  const { finerK, climbK, moreRain } = finerBy(climate, elevationM, finer);
  const monthKelvin = Math.max(40, readMonth(sol.tempK, m0, m1, frac) + climbK);
  const seaLevelKelvin = readMonth(sol.seaLevelK, m0, m1, frac) + finerK;
  const annualMeanKelvin = Math.max(40, read4(sol.meanTempK) + climbK);
  const warmestMonthKelvin = Math.max(40, read4(sol.warmestMonthK) + climbK);
  const coldestMonthKelvin = Math.max(40, read4(sol.coldestMonthK) + climbK);

  const annualRainMYr = Math.max(0, read4(sol.annualRainMYr)) * moreRain;
  const rainKgS = Math.max(0, readMonth(sol.rainKgM2S, m0, m1, frac)) * moreRain;
  const evapKgS = readMonth(sol.evapKgM2S, m0, m1, frac);
  const petKgS = Math.max(0, readMonth(sol.petKgM2S, m0, m1, frac));
  const rainMmDay = rainKgS * 86400;
  const rainMYr = rainKgS * EARTH_YEAR_S * 1e-3;
  const annualRunoffMYr = read4(sol.annualRunoffMYr) * moreRain;
  const annualPetMYr = Math.max(0, read4(sol.annualPetMYr));
  const evapMmDay = evapKgS * 86400;
  const petMmDay = petKgS * 86400;

  const snowKgM2 = Math.max(0, readMonth(sol.snowKgM2, m0, m1, frac));
  const snowCover = sat(snowKgM2 / (snowKgM2 + 12));
  const snowShare = sat(readMonth(sol.snowShare, m0, m1, frac));
  const iceGrowthKgM2Yr = Math.max(0, read4(sol.iceGrowthKgM2Yr));
  const glacierIce = isSea ? 0 : sat(read4(sol.glacierIce));
  const seaIce = isSea ? sat(readMonth(sol.seaIce, m0, m1, frac)) : 0;

  const windEastMS = readMonth(sol.windEastMS, m0, m1, frac);
  const windNorthMS = readMonth(sol.windNorthMS, m0, m1, frac);
  const windSpeedMS = Math.sqrt(windEastMS * windEastMS + windNorthMS * windNorthMS);
  const east = eastOf(dir);
  const north = cross3(dir, east);
  const windMS: Vector3 = [
    east[0] * windEastMS + north[0] * windNorthMS,
    east[1] * windEastMS + north[1] * windNorthMS,
    north[2] * windNorthMS,
  ];

  const gust = sat(readMonth(sol.gust, m0, m1, frac));
  const humidity = Math.max(0, readMonth(sol.humidity, m0, m1, frac));
  const soilWetness = isSea ? 1 : soilMonth(sol, m0, m1, frac);
  const cloud = sat(readMonth(sol.cloud, m0, m1, frac));
  const heaps = sat(readMonth(sol.heaps, m0, m1, frac));
  const decks = sat(readMonth(sol.decks, m0, m1, frac));
  const high = sat(readMonth(sol.high, m0, m1, frac));
  const sunlightWm2 = Math.max(0, readMonth(sol.sunWm2, m0, m1, frac));
  const currentWarmingK = isSea ? read4(sol.currentWarmingK) : 0;

  let diurnalDeltaK = 0;
  if ('noonTurn' in at && !r.sky.locked) {
    const sinLat = clamp(dz, -1, 1), cosLat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
    const sinDec = at.sinDeclination, cosDec = Math.sqrt(Math.max(0, 1 - sinDec * sinDec));
    const cosSunset = clamp(-(sinLat * sinDec) / Math.max(cosLat * cosDec, 1e-9), -1, 1);
    const hourAngle = TAU * at.noonTurn + r.sky.spinWay * atan2(dy, dx);
    const fluxScale = Math.sqrt(sunlightWm2 / 340);
    const cycleGate = Math.sqrt(1 - cosSunset * cosSunset) * cosLat * cosDec;
    const landDamp = mix(1, 0.12, seaFrac) * (1 - 0.52 * cloud) * (1 - 0.30 * soilWetness);
    const ampK = clamp(climate.diurnalBaseAmpK * fluxScale * cycleGate * landDamp, 0, 110);
    diurnalDeltaK = ampK * cos(hourAngle - WARMEST_AFTER_NOON_RAD);
  }

  const kelvin = Math.max(40, monthKelvin + diurnalDeltaK);
  const dryness = drynessIndex(annualPetMYr, annualRainMYr, annualMeanKelvin);
  const yearTurn = 'month' in at ? (at.month + 0.5) / MONTHS : at.yearTurn;
  const riverSwell = isSea ? 1 : riverSwellAt(climate.rivers, gridOf(climate.rivers.n).cellOf(dx, dy, dz), yearTurn);

  const zone = classifyClimateZone({
    isSea,
    seaIceCover: seaIce,
    glacierIceCover: glacierIce,
    meanTempK: annualMeanKelvin,
    warmestMonthK: warmestMonthKelvin,
    annualRainMYr,
    dryness,
    hasWater: r.hasWater,
  });

  return {
    kelvin,
    monthKelvin,
    seaLevelKelvin,
    annualMeanKelvin,
    warmestMonthKelvin,
    coldestMonthKelvin,
    rainMmDay,
    rainMYr,
    annualRainMYr,
    annualRunoffMYr,
    evapMmDay,
    petMmDay,
    dryness,
    snowKgM2,
    snowCover,
    snowShare,
    iceGrowthKgM2Yr,
    glacierIce,
    seaIce,
    windEastMS,
    windNorthMS,
    windMS,
    windSpeedMS,
    gust,
    humidity,
    soilWetness,
    cloud,
    heaps,
    decks,
    high,
    sunlightWm2,
    currentWarmingK,
    riverSwell,
    isSea,
    zone,
    zoneName: CLIMATE_ZONES[zone]!,
  };
}

export function sampleClimateAt(
  climate: WorldClimate,
  dir: readonly number[],
  elevationM: number,
  moment: Moment,
  finer?: FinerMaps,
): ClimateSample {
  return sampleCore(climate, dir, elevationM, seasonStateAt(climate.record.sky, moment), finer);
}

export function sampleClimateMonth(
  climate: WorldClimate,
  dir: readonly number[],
  elevationM: number,
  month: number,
  finer?: FinerMaps,
): ClimateSample {
  return sampleCore(climate, dir, elevationM, { month }, finer);
}

export function sampleClimateMonths(
  climate: WorldClimate,
  dir: readonly number[],
  elevationM: number,
  finer?: FinerMaps,
): readonly ClimateMonthEntry[] {
  const sol = climate.solution;
  const dx = dir[0]!, dy = dir[1]!, dz = dir[2]!;
  gridOf(sol.cellsAFace).four(dx, dy, dz, _idx, _w);
  const { climbK, moreRain } = finerBy(climate, elevationM, finer);
  const east = eastOf(dir);
  const north = cross3(dir, east);
  return Array.from({ length: MONTHS }, (_, m) => {
    const uE = read4(sol.windEastMS[m]!), uN = read4(sol.windNorthMS[m]!);
    return {
      kelvin: Math.max(40, read4(sol.tempK[m]!) + climbK),
      rainMm: Math.max(0, read4(sol.rainKgM2S[m]!) * moreRain * EARTH_DAY_S),
      wind: [east[0] * uE + north[0] * uN, east[1] * uE + north[1] * uN, north[2] * uN],
    };
  });
}
