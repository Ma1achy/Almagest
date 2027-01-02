import {
  EARTH_GRAVITY_MS2,
  EARTH_PRESSURE_PA,
  HALF_PI,
  PI,
  TAU,
  asin,
  clamp,
  exp,
  qsatKgM3,
  sin,
  smooth,
} from '../../../../universe/systems/air/climate/math';
import { ClimateGrid, gridOf } from '../grid';
import { Tower, towerOf } from '../tower';
import { hasSeasonalOrbit, type ClimateRecord } from '../../../../universe/systems/air/climate/record';
import { greyDepth, lostSlope, lostWm2 } from '../../../../universe/systems/air/climate/heat-laws';
import { oceanColumnReflectance } from './ocean';
import { sunHeightAt, type ClimateSky } from '../../../../universe/systems/air/climate/sky';
import { initialWetCloudShare } from '../../../../core/physics/light/gas/planet-albedo';

export const MONTHS = 12;
// source: limits of the grey radiation solve in runYears, K.
export const MIN_TEMPERATURE_K = 40, MAX_TEMPERATURE_K = 2000;

// source: day-to-day temperature spread within a month, K (positive-degree-day melt models, PRIOR 3 to 6 K)
export const WEATHER_SPREAD_K = 4.5;
// source: Manabe soil bucket water capacity, kg/m^2 (mm)
export const SOIL_CAPACITY_KGM2 = 150;

export interface WaterBudget {
  seaEvap: number;
  seaRain: number;
  landEvap: number;
  landRain: number;
  runoff: number;
  iceGrowth: number;
  groundChange: number;
  airChange: number;
  clipped: number;
}

export interface AnnualBudget {
  readonly returnHeatWm2: number;
  readonly radiationBalanceWm2: number;
  readonly budget: WaterBudget;
}

export interface ClimateSolution {
  readonly record: ClimateRecord;
  readonly greenhouse: number;
  readonly cellsAFace: number;
  readonly heightM: Float32Array;
  readonly seaDepthM: Float32Array;
  readonly seaMask: Float32Array;
  readonly tempK: readonly Float32Array[];
  readonly seaLevelK: readonly Float32Array[];
  readonly rainKgM2S: readonly Float32Array[];
  readonly evapKgM2S: readonly Float32Array[];
  readonly petKgM2S: readonly Float32Array[];
  readonly runoffKgM2S: readonly Float32Array[];
  readonly vapourKgM2: readonly Float32Array[];
  readonly snowKgM2: readonly Float32Array[];
  readonly soilWet: readonly Float32Array[];
  readonly cloud: readonly Float32Array[];
  readonly heaps: readonly Float32Array[];
  readonly decks: readonly Float32Array[];
  readonly high: readonly Float32Array[];
  readonly humidity: readonly Float32Array[];
  readonly snowShare: readonly Float32Array[];
  readonly seaIce: readonly Float32Array[];
  readonly windEastMS: readonly Float32Array[];
  readonly windNorthMS: readonly Float32Array[];
  readonly gust: readonly Float32Array[];
  readonly upslopeMS: readonly Float32Array[];
  readonly heaveMmS: readonly Float32Array[];
  readonly sunWm2: readonly Float32Array[];
  readonly meanTempK: Float32Array;
  readonly meanSeaLevelK: Float32Array;
  readonly warmestMonthK: Float32Array;
  readonly coldestMonthK: Float32Array;
  readonly annualRainMYr: Float32Array;
  readonly annualPetMYr: Float32Array;
  readonly annualRunoffMYr: Float32Array;
  readonly meanWindEastMS: Float32Array;
  readonly meanWindNorthMS: Float32Array;
  readonly meanHumidity: Float32Array;
  readonly meanCloud: Float32Array;
  readonly meanHeaps: Float32Array;
  readonly meanDecks: Float32Array;
  readonly meanHigh: Float32Array;
  readonly currentWarmingK: Float32Array;
  readonly currentVelMS: Float32Array;
  readonly upwellingMS: Float32Array;
  readonly iceGrowthKgM2Yr: Float32Array;
  readonly glacierIce: Float32Array;
  readonly radiationBalanceWm2: number;
  readonly budget: WaterBudget;
}

export interface SolveOptions {
  accelerate?: boolean;
  n?: number;
  coarseYears?: number;
  fineYears?: number;
}

export function emptyBudget(): WaterBudget {
  return {
    seaEvap: 0, seaRain: 0, landEvap: 0, landRain: 0,
    runoff: 0, iceGrowth: 0, groundChange: 0, airChange: 0, clipped: 0,
  };
}

// source: cold open ocean sinking weight for overturning return heat (photoreal/tools/objects/planet-climate/src/climate.rs)
export function sinkWeight(kelvin: number): number {
  return smooth(290, 276, kelvin) * smooth(264, 271, kelvin) + 1e-3;
}

const SUNS_A_MONTH = 3;
const COMPANION_PLACES = 12;

export interface MonthSun { sinDeclination: number; nearness: number }

export function sunsOfMonth(sky: ClimateSky, month: number): MonthSun[] {
  if (!hasSeasonalOrbit(sky)) return [{ sinDeclination: 0, nearness: 1 }];
  return Array.from({ length: SUNS_A_MONTH }, (_, k) => sunHeightAt(sky, (month + (k + 0.5) / SUNS_A_MONTH) / MONTHS));
}

// source: a companion's own round takes no whole number of years, so it is met at every longitude alike
const companions = new WeakMap<ClimateSky, readonly MonthSun[]>();
function companionPlaces(sky: ClimateSky): readonly MonthSun[] {
  const had = companions.get(sky);
  if (had) return had;
  const places = Array.from({ length: COMPANION_PLACES }, (_, k) => ({
    sinDeclination: sin(sky.tiltRad) * sin(TAU * (k + 0.5) / COMPANION_PLACES),
    nearness: 1,
  }));
  companions.set(sky, places);
  return places;
}

// source: mean starlight on level ground over a day, W/m^2, and mean sunlit cosine (Milankovitch; Berger 1978)
export function monthlySun(sky: ClimateSky, dx: number, dz: number, places: readonly MonthSun[]): [number, number] {
  let fluxSum = 0, dayWeight = 0, cosSum = 0;
  const sl = clamp(dz, -1, 1);
  const cl = Math.sqrt(Math.max(1e-9, 1 - sl * sl));
  const add = (flux: number, meanCos: number, litShare: number) => {
    fluxSum += flux * meanCos;
    cosSum += flux * meanCos;
    dayWeight += flux * litShare;
  };
  for (const sun of sky.suns) {
    const at = sun.companion ? companionPlaces(sky) : places;
    for (const { sinDeclination: sd, nearness } of at) {
      const flux = sun.fluxWm2 * nearness / at.length;
      if (sky.locked && !sun.companion) {
        const mu = Math.max(dx, 0);
        add(flux, mu, mu > 0 ? 1 : 0);
        continue;
      }
      const cd = Math.sqrt(Math.max(0, 1 - sd * sd));
      const x = -(sl * sd) / Math.max(cl * cd, 1e-12);
      const h = x <= -1 ? PI : x >= 1 ? 0 : HALF_PI - asin(x);
      add(flux, Math.max(0, (h * sl * sd + cl * cd * sin(h)) / PI), h / PI);
    }
  }
  return [fluxSum, dayWeight > 0 ? Math.max(0.05, cosSum / dayWeight) : 0.05];
}

export function evalLostRadiation(greenhouse: number, pScale: number, kelvin: number) {
  const tc = clamp(kelvin, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K), tau = greyDepth(greenhouse, pScale, tc);
  return { lostWm2: lostWm2(tau, tc), slopeWm2K: Math.max(0.3, lostSlope(tau, tc)) };
}

// source: saturated water vapour column capacity, kg/m^2, ~2.5 km scale height on Earth (photoreal/tools/objects/planet-climate)
export function vapourFullKgM2(r: ClimateRecord, kelvin: number): number {
  return qsatKgM3(kelvin) * 2500 * (EARTH_GRAVITY_MS2 / Math.max(r.gravityMS2, 0.2));
}

export interface SolverState {
  record: ClimateRecord;
  greenhouse: number;
  oceanColumnReflectance: number;
  grid: ClimateGrid;
  tower: Tower;
  h: Float32Array;
  depth: Float32Array;
  sea: Float32Array;
  t: Float32Array[];
  slMonth: Float32Array[];
  rain: Float32Array[];
  evap: Float32Array[];
  pet: Float32Array[];
  vap: Float32Array[];
  snow: Float32Array[];
  soil: Float32Array[];
  cloud: Float32Array[];
  heaps: Float32Array[];
  decks: Float32Array[];
  high: Float32Array[];
  hum: Float32Array[];
  wind3: Float32Array[];
  windE: Float32Array[];
  windN: Float32Array[];
  gust: Float32Array[];
  flake: Float32Array[];
  seaIce: Float32Array[];
  run: Float32Array[];
  upslope: Float32Array[];
  heave: Float32Array[];
  sunF: Float32Array[];
  sunMu: Float32Array[];
  cur: Float32Array;
  ice: Float32Array;
  rise: Float32Array;
  ground: Float32Array;
  warmMax: Float32Array;
  low: Float32Array;
  parch: Float32Array;
  store: Float32Array;
  sDif: Float32Array;
  overStep: Float64Array;
  overHeight: Float64Array;
  sAdv: Float32Array;
  sOut: Float32Array;
  sFull: Float32Array;
  sPet: Float32Array;
  sSup: Float32Array;
  sEv0: Float32Array;
  sEk: Float32Array;
  sQs: Float32Array;
  sBy: Float32Array;
  sX: Float32Array;
  sOld: Float32Array;
  sOwn: Float32Array;
  sB: Float32Array;
  sKs: Float32Array;
  sFall: Float32Array;
  sP: Float32Array;
  sHv: Float32Array;
}

export function makeState(
  record: ClimateRecord,
  greenhouse: number,
  mesh: number | ClimateGrid,
  h: Float32Array,
  depth: Float32Array,
  sea: Float32Array,
): SolverState {
  const grid = typeof mesh === 'number' ? gridOf(mesh) : mesh;
  const tower = typeof mesh === 'number' ? towerOf(mesh) : new Tower(grid);
  const c = grid.c;
  const zero12 = (fill = 0) => Array.from({ length: MONTHS }, () => {
    const a = new Float32Array(c);
    if (fill !== 0) a.fill(fill);
    return a;
  });
  const initCloud = record.hasWater ? initialWetCloudShare : clamp(0.02 + 0.06 * Math.min(record.pressurePa / EARTH_PRESSURE_PA, 2), 0, 0.14);
  const overStep = new Float64Array(4 * c), overHeight = new Float64Array(4 * c);
  for (let i = 0; i < c; i++) for (let q = 4 * i; q < 4 * i + 4; q++) {
    const here = h[i]!, there = h[grid.nb[q]!]!;
    overStep[q] = exp(-Math.abs(here - there) / 900);
    overHeight[q] = exp(-Math.max(here, there) / 2500);
  }
  return {
    record,
    greenhouse,
    oceanColumnReflectance: record.hasWater ? oceanColumnReflectance(record.sky) : 0,
    grid,
    tower,
    h,
    depth,
    sea,
    t: zero12(),
    slMonth: zero12(),
    rain: zero12(),
    evap: zero12(),
    pet: zero12(),
    vap: zero12(),
    snow: zero12(),
    soil: zero12(),
    cloud: zero12(initCloud),
    heaps: zero12(),
    decks: zero12(),
    high: zero12(),
    hum: zero12(),
    wind3: Array.from({ length: MONTHS }, () => new Float32Array(3 * c)),
    windE: zero12(),
    windN: zero12(),
    gust: zero12(),
    flake: zero12(),
    seaIce: zero12(),
    run: zero12(),
    upslope: zero12(),
    heave: zero12(),
    sunF: zero12(),
    sunMu: zero12(),
    cur: new Float32Array(3 * c),
    ice: new Float32Array(c),
    rise: new Float32Array(c),
    ground: new Float32Array(c),
    warmMax: new Float32Array(c),
    low: new Float32Array(c),
    parch: new Float32Array(c),
    store: new Float32Array(c),
    sDif: new Float32Array(4 * c),
    overStep,
    overHeight,
    sAdv: new Float32Array(4 * c),
    sOut: new Float32Array(c),
    sFull: new Float32Array(c),
    sPet: new Float32Array(c),
    sSup: new Float32Array(c),
    sEv0: new Float32Array(c),
    sEk: new Float32Array(c),
    sQs: new Float32Array(c),
    sBy: new Float32Array(c),
    sX: new Float32Array(c),
    sOld: new Float32Array(c),
    sOwn: new Float32Array(c),
    sB: new Float32Array(c),
    sKs: new Float32Array(c),
    sFall: new Float32Array(c),
    sP: new Float32Array(c),
    sHv: new Float32Array(c),
  };
}

export function updateWarmMax(st: SolverState): void {
  const c = st.grid.c, wm = st.warmMax;
  wm.fill(0);
  for (let m = 0; m < MONTHS; m++) {
    const tm = st.t[m]!;
    for (let i = 0; i < c; i++) {
      if (tm[i]! > wm[i]!) wm[i] = tm[i]!;
    }
  }
}
