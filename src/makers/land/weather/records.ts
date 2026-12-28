import type { ClimateSky } from '../terrain-processes/climate';
import type { Moment } from '../../../universe/time/clock';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { failed, succeeded, type Result } from '../../../core/result';
import type { WeatherError } from './faults';

export interface VapourRecord {
  readonly name: string;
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
  triplePointK: 273.15,
  triplePressurePa: 611.657,
  latentHeatJKg: 2.501e6,
  gasConstantJKgK: 461.5,
  liquidDensityKgM3: 1000,
  refractiveIndex: 1.333,
};

// source: NIST WebBook; whole-weather state.rs (Titan methane)
export const METHANE_VAPOUR: VapourRecord = {
  name: 'methane',
  triplePointK: 90.69,
  triplePressurePa: 11696,
  latentHeatJKg: 5.1e5,
  gasConstantJKgK: 518.3,
  liquidDensityKgM3: 450,
  refractiveIndex: 1.29,
};

// source: NIST WebBook; whole-weather state.rs
export const AMMONIA_VAPOUR: VapourRecord = {
  name: 'ammonia',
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

export interface GiantVortexRecord {
  readonly lonDeg: number;
  readonly latDeg: number;
  readonly radiusM: number;
  readonly aspectRatio: number;
  readonly peakSpeedMS: number;
  readonly driftDegPerDay: number;
  readonly anticyclonic: boolean;
}

export interface GiantRecord {
  readonly name: string;
  readonly bandLats: readonly number[];
  readonly bandClouds: readonly number[];
  readonly bandDyes: readonly number[];
  readonly bandRoughs: readonly number[];
  readonly jetLats: readonly number[];
  readonly jetWinds: readonly number[];
  readonly reliefKm: number;
  readonly day?: number;
  readonly night?: number;
  readonly shiftDeg?: number;
  readonly deformationRadiusM: number;
  readonly waves: readonly { readonly latRad: number; readonly wideRad: number; readonly northMS: number; readonly count: number; readonly driftRadS: number }[];
  readonly vortices: readonly GiantVortexRecord[];
  readonly stormsPerDay: number;
  readonly stormLifeDays: number;
  readonly stormRadiiM: readonly [number, number];
  readonly stormLats: readonly number[];
  readonly stormWeights: readonly number[];
}

export interface WeatherWorld {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly sky: ClimateSky;
  readonly lapseKM: number;
  readonly surfacePressurePa: number;
  readonly meanTemperatureK: number;
  readonly molarMassKg: number;
  readonly heatCapacityJKgK: number;
  readonly waterShare: number;
  readonly dustSupply: number;
  readonly landRoughnessM: number;
  readonly giant?: GiantRecord;
  readonly vapour: VapourRecord;
}

export interface ClimateMeanSample {
  readonly seaLevelTemperatureK: number;
  readonly dayWaveK: number;
  readonly elevationM: number;
  readonly seaShare: number;
  readonly precipitationMYr: number;
  readonly relativeHumidity: number;
  readonly meanWindEastMS: number;
  readonly meanWindNorthMS: number;
  readonly inlandShare: number;
  readonly upwindSlope: number;
  readonly ridgeHeightM: number;
  readonly ridgeHalfWidthM: number;
  readonly leeDistanceM: number;
  readonly meanHeapsCover: number;
  readonly meanDecksCover: number;
  readonly meanHighCover: number;
}

export interface ClimateMean {
  sampleAt(dir: Vector3, moment: Moment): ClimateMeanSample;
}

// source: universal gas constant CODATA 2018, J / (mol K)
export const GAS_CONSTANT_J_MOL_K = 8.314462618;

export function specificGasConstant(world: WeatherWorld): number {
  return GAS_CONSTANT_J_MOL_K / world.molarMassKg;
}

export const starFluxWm2 = (world: WeatherWorld): number => world.sky.suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
export const spinDayS = (world: WeatherWorld): number => Math.abs(world.sky.spinS);

export function withAir(world: WeatherWorld): Result<WeatherWorld, WeatherError> {
  return !world.giant && world.surfacePressurePa < 50
    ? failed({ kind: 'no-atmosphere', surfacePressurePa: world.surfacePressurePa }) : succeeded(world);
}

export function validateDirection(dir: Vector3): Result<Vector3, WeatherError> {
  if (!Number.isFinite(dir[0]) || !Number.isFinite(dir[1]) || !Number.isFinite(dir[2])) {
    return failed({ kind: 'invalid-direction', length: NaN });
  }
  const length = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(length > 1e-6)) {
    return failed({ kind: 'invalid-direction', length });
  }
  return succeeded([dir[0] / length, dir[1] / length, dir[2] / length]);
}

export function validateAltitude(altitudeM: number): Result<number, WeatherError> {
  if (!(altitudeM >= 0 && Number.isFinite(altitudeM))) {
    return failed({ kind: 'invalid-altitude', altitudeM });
  }
  return succeeded(altitudeM);
}

export function hadleyEdgeRad(world: WeatherWorld): number {
  // source: Kaspi & Showman (2015) Hadley cell edge scaling with rotation rate^-0.4
  const deg = Math.min(80, Math.max(14, 30 * (86164 / spinDayS(world)) ** -0.4));
  return deg * Math.PI / 180;
}

export function properPlace(world: WeatherWorld, dir: Vector3, altitudeM: number): Result<Vector3, WeatherError> {
  const air = withAir(world);
  if (!air.ok) return air;
  const height = validateAltitude(altitudeM);
  return height.ok ? validateDirection(dir) : height;
}
