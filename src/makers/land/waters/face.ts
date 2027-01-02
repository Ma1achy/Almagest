import { eastNorthAt } from './compass';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { StarSystem } from '../../../universe/systems/record';
import type { Gases } from '../../../universe/systems/air/sea';
import { unit } from '../terrain/noise';
import { floatOnWaters, worldAnnualBudget } from './budget';
import type { DepthColumnReading } from './depth';
import { surelyDry } from './dry/reach';
import type { DissolvedMatter } from './light/optics';
import type {
  HarbourReading,
  ParticlesWaterReading,
  SoundWaterReading,
  WaterHappeningReading,
} from './givers';
import { holdsNoLiquid, type LiquidKind, type LiquidRecord } from './liquids';
import { sampleWaterPlace, type ResolvedWaterQuery } from './sample';
import type { CurrentReading } from './sea/currents';
import type { BuoyancyFault, BuoyancyReading, FloatingBodyRecord } from './sea/float';
import type { IceReading } from './sea/ice';
import type { AnnualWaterBudget, LevelReading, LocalClimateForLevel, RiverPlace } from './sea/level';
import { readRunoff, type LakeReleaseAt, type RainForRunoff, type RiverRouting, type RiverRunoffReading } from './rivers/runoff';
import type { StormSwellTrack } from './sea/storm-swell';
import { windBelts, type WindBelt } from './sea/swell';
import type { WaveReading } from './sea/waves';
import type { CrustSeamAtPlace } from './sea/zones';

export type WaterBodyKind = 'none' | 'sea' | 'lake' | 'river' | 'pool' | 'ground-water';

export interface LocalClimateSample extends LocalClimateForLevel {
  readonly currentWarmingK: number;
  readonly riverSwell?: number;
}

export interface SpringWater {
  readonly warmthK: number;
  readonly saltGKg: number;
  readonly matter: DissolvedMatter;
}

export interface ClosedBasinSample {
  readonly closed: boolean;
  readonly levelM: number;
  readonly salty: boolean;
  readonly spring?: SpringWater;
  readonly reachM?: number;
}

export interface WatersSpatialIndex {
  readonly cellsAcross: number;
  readonly start: Uint32Array;
  readonly list: Uint32Array;
}

export interface WatersWorld {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly ageGyr: number;
  readonly dayS: number;
  readonly tiltRad: number;
  readonly lockedToStar?: boolean;
  readonly waterShare: number;
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly airMolarMassKgMol: number;
  readonly gases?: Gases;
  readonly haze?: number;
  readonly hazeKind?: string;
  readonly saltGKg?: number;
  readonly pH?: number;
  readonly oxygenMgKg?: number;
  readonly starWarmthK?: number;
  readonly starFluxWm2?: number;
  readonly imaginedLife?: boolean;
  readonly matter?: DissolvedMatter;
  readonly liquidOverride?: LiquidRecord;
  readonly system?: StarSystem;
  readonly bodyId?: string;
  readonly lapseKPerM?: number;
  readonly crustHeatWm2?: number;
  readonly bedHeightM: (dir: Vector3, cellM?: number) => number;
  readonly climateAt: (dir: Vector3) => LocalClimateSample;
  readonly stormTracks?: () => Answer<readonly StormSwellTrack[]>;
  readonly surfaceAt?: (dir: Vector3, cellM: number) => Answer<LocalClimateSample>;
  readonly rainForRunoff?: (cellM: number) => RainForRunoff;
  readonly lakeReleaseAt?: LakeReleaseAt;
  readonly riverRouting?: () => RiverRouting | undefined;
  readonly rivers?: Float32Array;
  readonly lakes?: Float32Array;
  readonly spatialIndex?: WatersSpatialIndex;
  readonly closedBasinAt?: (dir: Vector3) => ClosedBasinSample | undefined;
  readonly crustAt?: (dir: Vector3) => CrustSeamAtPlace | undefined;
}

export interface WaterPlaceQuery {
  readonly dir: Vector3;
  readonly footprintM?: number;
  readonly subSurfaceDepthM?: number;
  readonly localEastOffsetM?: number;
  readonly localNorthOffsetM?: number;
  readonly bodyPositionM?: Vector3;
  readonly includeGroundWater?: boolean;
  // source: OURS, land is laid down by the climate of its place, and neither by the wind and the tide of this hour nor by the storm behind its swell
  readonly mean?: boolean;
}

export function waterPointFromWatcher(
  watcherBodyPositionM: Vector3,
  offsetBodyM: Vector3,
  options?: Omit<WaterPlaceQuery, 'dir' | 'bodyPositionM' | 'localEastOffsetM' | 'localNorthOffsetM'>,
): WaterPlaceQuery {
  const target: Vector3 = [
    watcherBodyPositionM[0] + offsetBodyM[0],
    watcherBodyPositionM[1] + offsetBodyM[1],
    watcherBodyPositionM[2] + offsetBodyM[2],
  ];
  return {
    ...options,
    dir: unit(target),
    bodyPositionM: target,
  };
}

export type WatersFault =
  | { readonly kind: 'invalid-world'; readonly field: string; readonly value: number }
  | { readonly kind: 'invalid-direction'; readonly dir: readonly number[] }
  | { readonly kind: 'invalid-query-number'; readonly field: string; readonly value: number }
  | { readonly kind: 'surface-forcing'; readonly cause: AnswerFault }
  | { readonly kind: 'no-river-at-place'; readonly dir: Vector3 }
  | BuoyancyFault;

export interface WaterReading {
  readonly present: boolean;
  readonly surfacePresent: boolean;
  readonly bodyKind: WaterBodyKind;
  readonly liquid: LiquidKind | null;
  readonly liquidRecord: LiquidRecord | null;
  readonly bedHeightM: number;
  readonly swellSource?: 'active-storm-tracks' | 'climate';
  readonly stillLevelM: number;
  readonly surfaceLevelM: number;
  readonly depthM: number;
  readonly waterTableM: number;
  readonly figureRiseM?: number;
  readonly levelUp?: Vector3;
  readonly aquiferDepthM: number;
  readonly flowEastMS: number;
  readonly flowNorthMS: number;
  readonly flowUpMS: number;
  readonly flowSpeedMS: number;
  readonly flowVectorBodyMS: Vector3;
  readonly riverDischargeM3S?: number;
  readonly riverPlace?: RiverPlace;
  readonly warmthK: number;
  readonly saltGKg: number;
  readonly clearnessM: number;
  readonly iceThicknessM: number;
  readonly iceCoverShare: number;
  readonly iceCarriesKg: number;
  readonly iceGrip: number;
  readonly ice: IceReading;
  readonly level: LevelReading;
  readonly current: CurrentReading;
  readonly wave: WaveReading;
  readonly column: DepthColumnReading;
  readonly particles: ParticlesWaterReading;
  readonly sound: SoundWaterReading;
  readonly harbour: HarbourReading;
  readonly happening: WaterHappeningReading;
  readonly why: string;
}

export interface WatersFace {
  readonly world: WatersWorld;
  readonly holdsNone: boolean;
  at(query: WaterPlaceQuery, at: Moment): Result<WaterReading, WatersFault>;
  dryAt(query: WaterPlaceQuery, at: Moment): boolean;
  float(body: FloatingBodyRecord, query: WaterPlaceQuery, at: Moment): Result<BuoyancyReading, WatersFault>;
  runoff(query: WaterPlaceQuery, at: Moment): Result<RiverRunoffReading, WatersFault>;
  annualBudget(stepsInYear?: number): AnnualWaterBudget;
}

// source: mean heat flow out of the Earth, 0.087 W/m2 (Pollack, Hurter and Johnson 1993).
export const EARTH_HEAT_WM2 = 0.087;

function resolveWaterQuery(world: WatersWorld, query: WaterPlaceQuery): Result<ResolvedWaterQuery, WatersFault> {
  const raw = query.dir;
  if (raw.length !== 3 || !Number.isFinite(raw[0]! + raw[1]! + raw[2]!)) {
    return failed({ kind: 'invalid-direction', dir: raw });
  }
  const len = Math.hypot(raw[0]!, raw[1]!, raw[2]!);
  if (!(len > 1e-12)) return failed({ kind: 'invalid-direction', dir: raw });
  let dir: Vector3 = [raw[0]! / len, raw[1]! / len, raw[2]! / len];

  const footprintM = query.footprintM ?? 0.5;
  const subDepthM = query.subSurfaceDepthM ?? 0;
  if (!(footprintM > 0 && Number.isFinite(footprintM))) {
    return failed({ kind: 'invalid-query-number', field: 'footprintM', value: footprintM });
  }
  if (!(subDepthM >= 0 && Number.isFinite(subDepthM))) {
    return failed({ kind: 'invalid-query-number', field: 'subSurfaceDepthM', value: subDepthM });
  }

  const offsetE = query.localEastOffsetM ?? 0;
  const offsetN = query.localNorthOffsetM ?? 0;
  let bodyPosM = query.bodyPositionM;
  if (bodyPosM) {
    if (bodyPosM.length !== 3 || !Number.isFinite(bodyPosM[0] + bodyPosM[1] + bodyPosM[2]) || Math.hypot(...bodyPosM) <= 1e-9) {
      return failed({ kind: 'invalid-direction', dir: bodyPosM });
    }
    dir = unit(bodyPosM);
  } else if (offsetE !== 0 || offsetN !== 0) {
    if (!Number.isFinite(offsetE + offsetN)) {
      return failed({ kind: 'invalid-query-number', field: 'localOffsetM', value: offsetE + offsetN });
    }
    const [e0, n0] = eastNorthAt(dir);
    const shifted: Vector3 = [
      dir[0] * world.radiusM + e0[0] * offsetE + n0[0] * offsetN,
      dir[1] * world.radiusM + e0[1] * offsetE + n0[1] * offsetN,
      dir[2] * world.radiusM + e0[2] * offsetE + n0[2] * offsetN,
    ];
    dir = unit(shifted);
    bodyPosM = [dir[0] * world.radiusM, dir[1] * world.radiusM, dir[2] * world.radiusM];
  }

  return succeeded({
    dir,
    bodyPosM,
    footprintM,
    subDepthM,
    includeGroundWater: query.includeGroundWater ?? true,
    mean: !!query.mean,
  });
}

export function openWaters(world: WatersWorld): Result<WatersFace, WatersFault> {
  if (!(world.radiusM > 0 && Number.isFinite(world.radiusM))) {
    return failed({ kind: 'invalid-world', field: 'radiusM', value: world.radiusM });
  }
  if (!(world.gravityMS2 > 0 && Number.isFinite(world.gravityMS2))) {
    return failed({ kind: 'invalid-world', field: 'gravityMS2', value: world.gravityMS2 });
  }
  if (!(world.warmthK >= 0 && Number.isFinite(world.warmthK))) {
    return failed({ kind: 'invalid-world', field: 'warmthK', value: world.warmthK });
  }
  if (!(world.pressurePa >= 0 && Number.isFinite(world.pressurePa))) {
    return failed({ kind: 'invalid-world', field: 'pressurePa', value: world.pressurePa });
  }
  if (!(world.airMolarMassKgMol > 0 && Number.isFinite(world.airMolarMassKgMol))) {
    return failed({ kind: 'invalid-world', field: 'airMolarMassKgMol', value: world.airMolarMassKgMol });
  }
  if (!(world.waterShare >= 0 && world.waterShare <= 1 && Number.isFinite(world.waterShare))) {
    return failed({ kind: 'invalid-world', field: 'waterShare', value: world.waterShare });
  }

  let tracks: Answer<readonly StormSwellTrack[]> | undefined;
  const swells = world.stormTracks;
  const tracksOfWorld = swells && (() => tracks ??= swells());
  let belts: readonly WindBelt[] | undefined;
  const windBeltsOfWorld = () => belts ??= windBelts(d => {
    const c = world.climateAt(d);
    return [c.windEastMS, c.windNorthMS];
  });

  const at = (query: WaterPlaceQuery, momentNow: Moment) => {
    const resolved = resolveWaterQuery(world, query);
    if (!resolved.ok) return resolved;
    return sampleWaterPlace(world, EARTH_HEAT_WM2, windBeltsOfWorld, resolved.value, momentNow, tracksOfWorld);
  };

  const dry = surelyDry(world, tracksOfWorld), holdsNone = holdsNoLiquid({ ...world, override: world.liquidOverride });
  return succeeded({
    world,
    holdsNone,
    at,
    dryAt(query, momentNow) {
      const resolved = resolveWaterQuery(world, query);
      return resolved.ok && (holdsNone || dry(resolved.value.dir, resolved.value.footprintM, momentNow));
    },
    float: (body, query, momentNow) => floatOnWaters(world, at, body, query, momentNow),
    runoff: (query, momentNow) => readRunoff(world, at, query, momentNow),
    annualBudget: (stepsInYear = 24) => worldAnnualBudget(world, EARTH_HEAT_WM2, stepsInYear),
  });
}

export function waterAt(
  world: WatersWorld,
  query: WaterPlaceQuery,
  at: Moment,
): Result<WaterReading, WatersFault> {
  const opened = openWaters(world);
  if (!opened.ok) return opened;
  return opened.value.at(query, at);
}
