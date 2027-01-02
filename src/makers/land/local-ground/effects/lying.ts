import { smoothstep01 as smooth } from '../../../../core/math/smooth';
import type { WeatherSample } from '../../weather/sky/column';

export interface GroundHour {
  readonly rainMmH: number;
  readonly snowMmH: number;
  readonly airK: number;
  readonly groundK: number;
  readonly freezeK: number;
  readonly windMS: number;
  readonly dustDepth: number;
  readonly frost: number;
  readonly dew: number;
  readonly ashMmH?: number;
}

export interface Memory { readonly film: number; readonly pores: number; readonly pool: number; readonly soakMmH: number }
// source: cloud/planet-weather wet.rs ROCK, SOIL, SAND: how long film, pores and puddles last, s; soaking, mm/h.
export const MEMORY = {
  rock: { film: 420, pores: 2400, pool: 9000, soakMmH: 0.6 },
  soil: { film: 240, pores: 14400, pool: 6000, soakMmH: 4 },
  sand: { film: 60, pores: 9000, pool: 900, soakMmH: 60 },
} as const satisfies Record<string, Memory>;

export interface Lying {
  readonly snowSweMm: number;
  readonly snowKgM3: number;
  readonly snowAgeH: number;
  readonly filmMm: number;
  readonly poresMm: number;
  readonly poolMm: number;
  readonly dustGM2: number;
  readonly ashMm: number;
  readonly frost: number;
  readonly dew: number;
  readonly meltMmH: number;
}

export const BARE: Lying = { snowSweMm: 0, snowKgM3: 100, snowAgeH: 0, filmMm: 0, poresMm: 0, poolMm: 0, dustGM2: 0, ashMm: 0, frost: 0, dew: 0, meltMmH: 0 };

// source: Hock 2003, J. Hydrol. 282, 104: snow melts 2.5 to 11 mm a day for each degree above freezing.
const MELT_MM_PER_K_DAY = 4;
// source: warm rain gives up 4.18 kJ/kg/K, ice takes 334 kJ/kg to melt.
const RAIN_MELTS = 4.18 / 334;
// source: Judson and Doesken 2000, BAMS 81, 1577, new snow near 100 kg/m3; Anderson 1976 (NOAA TR NWS 19), settled snow near 350, wet near 450.
const NEW_SNOW = 100, SETTLED_SNOW = 350, WET_SNOW = 450, SETTLES_S = 5 * 86400;
// source: PRIOR, dust columns of some 3.5 g/m2 for each unit of optical depth, settling in some five days; a millimetre of rain washes most of it off the leaves.
const DUST_G_PER_DEPTH = 3.5, DUST_SETTLES_S = 5 * 86400, DUST_WASH_MM = 2;

const fade = (dt: number, tau: number) => Math.exp(-dt / tau);
// source: cloud/planet-weather wet.rs after: the exact integral of a steady fall against an exponential memory, mm.
const remember = (kept: number, mmH: number, tau: number, dt: number) => kept * fade(dt, tau) + mmH / 3600 * tau * (1 - fade(dt, tau));

export function stepLying(was: Lying, hour: GroundHour, memory: Memory, dt = 3600): Lying {
  const hours = dt / 3600, warmth = hour.airK - hour.freezeK;
  const fresh = hour.snowMmH * hours;
  let swe = was.snowSweMm + fresh;
  const bySun = Math.max(0, hour.groundK - hour.freezeK);
  const could = MELT_MM_PER_K_DAY * Math.max(0, 0.7 * warmth + 0.3 * bySun) * dt / 86400 + hour.rainMmH * hours * Math.max(0, warmth) * RAIN_MELTS;
  const melt = Math.min(swe, could);
  swe -= melt;
  const settled = melt > 0 ? WET_SNOW : SETTLED_SNOW;
  const old = was.snowKgM3 + (settled - was.snowKgM3) * (1 - fade(dt, SETTLES_S));
  const density = swe <= 0 ? NEW_SNOW : (old * was.snowSweMm + NEW_SNOW * fresh) / Math.max(was.snowSweMm + fresh, 1e-9);
  const running = hour.rainMmH + melt / hours;
  const frozen = warmth < 0 && hour.rainMmH <= 0;
  const water = (kept: number, mmH: number, tau: number) => frozen ? kept : remember(kept, mmH, tau, dt);
  const thawed = hour.groundK > hour.freezeK;
  return {
    snowSweMm: swe,
    snowKgM3: density,
    snowAgeH: swe <= 0 || hour.snowMmH > 0.05 ? 0 : was.snowAgeH + hours,
    filmMm: water(was.filmMm, running, memory.film),
    poresMm: water(was.poresMm, running, memory.pores),
    poolMm: water(was.poolMm, Math.max(running - memory.soakMmH, 0), memory.pool),
    dustGM2: (was.dustGM2 * fade(dt, 30 * 86400) + DUST_G_PER_DEPTH * hour.dustDepth * dt / DUST_SETTLES_S) * Math.exp(-hour.rainMmH * hours / DUST_WASH_MM),
    ashMm: (was.ashMm + (hour.ashMmH ?? 0) * hours) * fade(dt * (1 + hour.rainMmH), 90 * 86400),
    frost: thawed ? 0 : Math.max(was.frost * fade(dt, 86400), hour.frost),
    dew: Math.max(was.dew * fade(dt, 3 * 3600 / (1 + hour.windMS / 4)), hour.dew),
    meltMmH: melt / hours,
  };
}

export interface LyingSeen {
  readonly snowDepthM: number;
  readonly snowCover: number;
  readonly filmShare: number;
  readonly poreShare: number;
  readonly runM: number;
}

// source: cloud/planet-weather lying.rs settle: snow comes to rest less where it is steep, none past a rise of 1.5 in 1.
export const liesOnSlope = (slope: number): number => 1 - smooth(0.75, 1.5, slope);

export function seenOn(lying: Lying, slope = 0): LyingSeen {
  const stays = liesOnSlope(slope);
  const depth = lying.snowSweMm / lying.snowKgM3 * stays;
  return {
    snowDepthM: depth,
    snowCover: smooth(0, 0.05, depth),
    // source: cloud/planet-weather wet.rs soak_of.
    filmShare: 1 - Math.exp(-lying.filmMm / 0.10),
    poreShare: 1 - Math.exp(-lying.poresMm / 1.6),
    runM: Math.max(lying.poolMm, 0) * 1e-3,
  };
}

export function hourOf(sample: WeatherSample): GroundHour {
  const { sky } = sample, fall = sky.precipitation, rate = fall.groundRateMmH;
  const solid = fall.kind === 'snow' ? 1 : fall.kind === 'sleet' ? 0.5 : fall.kind === 'hail' ? 1 : 0;
  return {
    rainMmH: rate * (1 - solid),
    snowMmH: rate * solid,
    airK: sample.surfaceTemperatureK,
    groundK: sample.groundTemperatureK,
    freezeK: sample.vapour.triplePointK,
    windMS: sample.wind.speed10mMS,
    dustDepth: sky.dust.opticalDepth,
    frost: sky.frostIntensity,
    dew: sky.dewIntensity,
  };
}

export function lieOver(hours: readonly GroundHour[], memory: Memory = MEMORY.soil, from: Lying = BARE): Lying {
  return hours.reduce((was, hour) => stepLying(was, hour, memory), from);
}

// source: Caine 1980, Geogr. Ann. 62A, 23: slopes fail when the mean fall over D hours passes 14.82 D^-0.39 mm an hour.
const SLIDE_A = 14.82, SLIDE_B = 0.39, STEEP_ENOUGH = 0.5;
export function slideExcess(hours: readonly GroundHour[], slope: number): number {
  if (slope < STEEP_ENOUGH) return 0;
  let water = 0, most = 0;
  for (let d = 1; d <= Math.min(hours.length, 72); d++) {
    const hour = hours[hours.length - d]!;
    water += hour.rainMmH;
    most = Math.max(most, water / d / (SLIDE_A * d ** -SLIDE_B));
  }
  return Math.max(0, most - 1);
}
