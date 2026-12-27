import { eastNorthAt } from './compass';
import { failed, succeeded, type Result } from '../../core/result';
import type { Vector3 } from '../../core/light/sunlight';
import type { Moment } from '../../universe/time/clock';
import type { StarSystem } from '../../universe/systems/record';
import type { Gases } from '../../universe/systems/air/sea';
import { add, clamp, sat, scale, smooth, unit } from '../land/noise';
import { NO_PARTS, currentAt, measureStrait, type CurrentReading } from './sea/currents';
import {
  depthColumnAt,
  type CrustSeamAtPlace,
  type DepthColumnReading,
} from './depth';
import {
  floatBody,
  type BuoyancyFault,
  type BuoyancyReading,
  type FloatingBodyRecord,
} from './sea/float';
import { illuminationAt } from './light/daylight';
import { fetchM as fetchOf } from './sea/fetch';
import { NO_INLAND, RIVER_STRIDE, inlandWaterAt } from './sea/inland';
import {
  harbourAt,
  particlesWaterAt,
  soundWaterAt,
  waterHappeningAt,
  waysWaterAt,
  type HarbourReading,
  type ParticlesWaterReading,
  type SoundWaterReading,
  type WaterHappeningReading,
  type WaysWaterReading,
} from './givers';
import { iceAt, type IceReading } from './sea/ice';
import {
  annualWaterBudget,
  levelAt,
  tidePoolAt,
  waterTableHeightM,
  type AnnualWaterBudget,
  type LevelInputs,
  type LevelReading,
} from './sea/level';
import {
  LIQUID_RECORDS,
  chooseWorldLiquid,
  freezingWarmthK,
  liquidDensityKgM3,
  type LiquidKind,
  type LiquidRecord,
} from './liquids';
import { openWaterMatter } from './light/optics';
import type { GasOverLiquid } from './light/spectrum';
import { swellsAt, windBelts, type WindBelt } from './sea/swell';
import { tideScheduleAt } from './sea/tides';
import { waterWavesAt, type WaveReading } from './sea/waves';

export type WaterBodyKind = 'none' | 'sea' | 'lake' | 'river' | 'pool' | 'ground-water';

export interface LocalClimateSample {
  readonly warmthK: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly rainMYr: number;
  readonly currentWarmingK: number;
  readonly inlandShare: number;
}

export interface ClosedBasinSample {
  readonly closed: boolean;
  readonly levelM: number;
  readonly salty: boolean;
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
  readonly gases?: Gases;
  readonly haze?: number;
  readonly hazeKind?: string;
  readonly saltGKg?: number;
  readonly pH?: number;
  readonly oxygenMgKg?: number;
  readonly starWarmthK?: number;
  readonly starFluxWm2?: number;
  readonly imaginedLife?: boolean;
  readonly liquidOverride?: LiquidRecord;
  readonly system?: StarSystem;
  readonly bodyId?: string;
  readonly lapseKPerM?: number;
  readonly crustHeatWm2?: number;
  readonly bedHeightM: (dir: Vector3) => number;
  readonly climateAt: (dir: Vector3) => LocalClimateSample;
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
  | BuoyancyFault;

export interface WaterReading {
  readonly present: boolean;
  readonly surfacePresent: boolean;
  readonly bodyKind: WaterBodyKind;
  readonly liquid: LiquidKind | null;
  readonly liquidRecord: LiquidRecord | null;
  readonly bedHeightM: number;
  readonly stillLevelM: number;
  readonly surfaceLevelM: number;
  readonly depthM: number;
  readonly waterTableM: number;
  readonly aquiferDepthM: number;
  readonly flowEastMS: number;
  readonly flowNorthMS: number;
  readonly flowUpMS: number;
  readonly flowSpeedMS: number;
  readonly flowVectorBodyMS: Vector3;
  readonly warmthK: number;
  readonly saltGKg: number;
  readonly clearnessM: number;
  readonly iceThicknessM: number;
  readonly iceCoverShare: number;
  readonly ice: IceReading;
  readonly level: LevelReading;
  readonly current: CurrentReading;
  readonly wave: WaveReading;
  readonly column: DepthColumnReading;
  readonly ways: WaysWaterReading;
  readonly particles: ParticlesWaterReading;
  readonly sound: SoundWaterReading;
  readonly harbour: HarbourReading;
  readonly happening: WaterHappeningReading;
  readonly why: string;
}

export interface WatersFace {
  readonly world: WatersWorld;
  at(query: WaterPlaceQuery, at: Moment): Result<WaterReading, WatersFault>;
  float(body: FloatingBodyRecord, query: WaterPlaceQuery, at: Moment): Result<BuoyancyReading, WatersFault>;
  annualBudget(stepsInYear?: number): AnnualWaterBudget;
}

// source: mean heat flow out of the Earth, 0.087 W/m2 (Pollack, Hurter and Johnson 1993).
export const EARTH_HEAT_WM2 = 0.087;

function normalizeDir(raw: readonly number[]): Result<Vector3, WatersFault> {
  if (raw.length !== 3 || !Number.isFinite(raw[0]! + raw[1]! + raw[2]!)) {
    return failed({ kind: 'invalid-direction', dir: raw });
  }
  const len = Math.hypot(raw[0]!, raw[1]!, raw[2]!);
  if (!(len > 1e-12)) {
    return failed({ kind: 'invalid-direction', dir: raw });
  }
  return succeeded([raw[0]! / len, raw[1]! / len, raw[2]! / len]);
}

const STILL: CurrentReading = { eastMS: 0, northMS: 0, upMS: 0, speedMS: 0, vectorBodyMS: [0, 0, 0], surfaceEastMS: 0, surfaceNorthMS: 0, ekmanDepthM: 0, straitBoost: 1, frontShare: 0, parts: NO_PARTS };

// source: Darcy's law q = -K grad h, K = 1.5e-5 m/s of a fine clean sand (Freeze and Cherry 1979, table 2.2); OURS: one K for all rock, until the rock of the place says its own.
const SAND_CONDUCTS_MS = 1.5e-5;

function groundFlowAt(dir: Vector3, stepM: number, [plusE, minusE, plusN, minusN]: readonly number[]): CurrentReading {
  const [east, north] = eastNorthAt(dir);
  const eastMS = -SAND_CONDUCTS_MS * (plusE! - minusE!) / (2 * stepM), northMS = -SAND_CONDUCTS_MS * (plusN! - minusN!) / (2 * stepM);
  const vectorBodyMS: Vector3 = [east[0] * eastMS + north[0] * northMS, east[1] * eastMS + north[1] * northMS, east[2] * eastMS + north[2] * northMS];
  return { ...STILL, eastMS, northMS, speedMS: Math.hypot(eastMS, northMS), vectorBodyMS };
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
  if (!(world.waterShare >= 0 && world.waterShare <= 1 && Number.isFinite(world.waterShare))) {
    return failed({ kind: 'invalid-world', field: 'waterShare', value: world.waterShare });
  }

  const bedFn = world.bedHeightM;
  const climateFn = world.climateAt;
  let belts: readonly WindBelt[] | undefined;
  const windBeltsOfWorld = () => belts ??= windBelts(d => {
    const c = climateFn(d);
    return [c.windEastMS, c.windNorthMS];
  });
  const baseOpenSeaSaltGKg = world.saltGKg ?? 34.8;
  const basePh = world.pH ?? 8.1;
  const lockedToStar = !!world.lockedToStar;

  const at = (query: WaterPlaceQuery, momentNow: Moment): Result<WaterReading, WatersFault> => {
    const norm = normalizeDir(query.dir);
    if (!norm.ok) return norm;
    let dir = norm.value;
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

    const [east, north] = eastNorthAt(dir);
    const bedHereM = bedFn(dir);
    const atSeaLevel = climateFn(dir);
    const climate = { ...atSeaLevel, warmthK: atSeaLevel.warmthK - (world.lapseKPerM ?? 0) * Math.max(0, bedHereM) };
    const crust = world.crustAt?.(dir);
    const geothermalWm2 = crust?.heatWm2 ?? world.crustHeatWm2 ?? EARTH_HEAT_WM2;

    const worldLiquid = chooseWorldLiquid({
      warmthK: world.warmthK,
      localWarmthK: climate.warmthK,
      pressurePa: world.pressurePa,
      waterShare: world.waterShare,
      saltGKg: baseOpenSeaSaltGKg,
      gases: world.gases,
      hazeKind: world.hazeKind,
      geothermalHeatWm2: geothermalWm2,
      override: world.liquidOverride,
    });

    const gradStepM = clamp(Math.max(footprintM * 2, 250), 120, Math.max(8000, world.radiusM * 0.002));
    const dAng = gradStepM / world.radiusM;
    const dirPlusE = unit(add(dir, scale(east, dAng)));
    const dirMinusE = unit(add(dir, scale(east, -dAng)));
    const dirPlusN = unit(add(dir, scale(north, dAng)));
    const dirMinusN = unit(add(dir, scale(north, -dAng)));

    const bedGradEast = (bedFn(dirPlusE) - bedFn(dirMinusE)) / (2 * gradStepM);
    const bedGradNorth = (bedFn(dirPlusN) - bedFn(dirMinusN)) / (2 * gradStepM);
    const gradMag = Math.hypot(bedGradEast, bedGradNorth);
    const shoreNormalEast = gradMag > 1e-6 ? bedGradEast / gradMag : 0;
    const shoreNormalNorth = gradMag > 1e-6 ? bedGradNorth / gradMag : 0;

    const { hit: inland, riverInfluenceShare } = worldLiquid && worldLiquid.kind !== 'lava'
      ? inlandWaterAt(world, dir, east, north, bedFn, footprintM)
      : { hit: NO_INLAND, riverInfluenceShare: 0 };

    const refLiquid = worldLiquid ?? LIQUID_RECORDS.water;
    const refSalt = inland.kind === 'river' || inland.kind === 'lake'
      ? 0.08
      : inland.kind === 'closed-sea' && inland.salty
        ? Math.max(120, baseOpenSeaSaltGKg * 3.5)
        : refLiquid.kind === 'water' || refLiquid.kind === 'brine'
          ? baseOpenSeaSaltGKg * (1 - 0.85 * riverInfluenceShare)
          : 0;
    const refDensity = liquidDensityKgM3(refLiquid, climate.warmthK, refSalt, world.pressurePa);

    const levelInputs: LevelInputs = {
      seed: world.seed,
      radiusM: world.radiusM,
      gravityMS2: world.gravityMS2,
      ageGyr: world.ageGyr,
      tiltRad: world.tiltRad,
      lockedToStar,
      waterShare: worldLiquid ? world.waterShare : 0,
      warmthK: world.warmthK,
      pressurePa: world.pressurePa,
      liquidDensityKgM3: refDensity,
      system: world.system,
      bodyId: world.bodyId,
    };

    const lvl = levelAt(levelInputs, dir, bedHereM, shoreNormalEast, shoreNormalNorth, climate, inland, momentNow);

    if (!worldLiquid) {
      const emptyIce = iceAt(refLiquid, dir, world.radiusM, climate.warmthK, 0, geothermalWm2, 0, 0, world.pressurePa, world.seed, footprintM);
      const emptyWave = waterWavesAt(dir, {
        seed: world.seed,
        radiusM: world.radiusM,
        gravityMS2: world.gravityMS2,
        liquid: refLiquid,
        liquidDensityKgM3: refDensity,
        gas: { densityKgM3: 0, kinematicViscosityM2S: 1.5e-5 },
        windEastMS: 0,
        windNorthMS: 0,
        fetchM: 0,
        durationHours: 1,
        stillLevelM: bedHereM - 100,
        bedHeightM: bedHereM,
        bedGradEast,
        bedGradNorth,
        swells: [],
        iceCalmShare: 1,
        iceCoverShare: 0,
        footprintM,
      }, momentNow);
      const emptyColumn = depthColumnAt({
        seed: world.seed,
        dir,
        liquid: refLiquid,
        matter: { chlorophyllMgM3: 0, cdomPerM: 0, siltGM3: 0, chalkPerM: 0 },
        totalDepthM: 0,
        queryDepthM: 0,
        surfacePressurePa: world.pressurePa,
        surfaceWarmthK: climate.warmthK,
        surfaceSaltGKg: 0,
        surfacePh: basePh,
        hasOxygen: false,
        riverFreshShare: 0,
        gravityMS2: world.gravityMS2,
        windSpeedMS: 0,
        dayS: world.dayS,
        lockedToStar,
        starWarmthK: world.starWarmthK ?? 5772,
        starFluxWm2: world.starFluxWm2 ?? 1361,
        starCosineZenith: 0.5,
        iceThicknessM: 0,
        iceLightTransmissionShare: 1,
        bodyKind: 'none',
        shelterShare: 0,
        imaginedLife: !!world.imaginedLife,
        crust,
      }, momentNow);
      const emptyCurrent = currentAt(dir, {
        seed: world.seed,
        radiusM: world.radiusM,
        gravityMS2: world.gravityMS2,
        dayS: world.dayS,
        airDensityKgM3: 0,
        liquid: refLiquid,
        liquidDensityKgM3: refDensity,
        totalDepthM: 0,
        queryDepthM: 0,
        windEastMS: 0,
        windNorthMS: 0,
        warmthK: climate.warmthK,
        warmthGradEastPerM: 0,
        warmthGradNorthPerM: 0,
        saltGKg: 0,
        saltGradEastPerM: 0,
        saltGradNorthPerM: 0,
        climateGyreWarmingK: 0,
        bedGradEast,
        bedGradNorth,
        straitConstriction: 1,
        straitAxisEast: 1,
        straitAxisNorth: 0,
        iceCoverShare: 0,
        tide: lvl.tide,
        inland,
      });
      const sched = tideScheduleAt(world.system, world.bodyId, dir, momentNow);
      return succeeded({
        present: false,
        surfacePresent: false,
        bodyKind: 'none',
        liquid: null,
        liquidRecord: null,
        bedHeightM: bedHereM,
        stillLevelM: bedHereM,
        surfaceLevelM: bedHereM,
        depthM: 0,
        waterTableM: bedHereM - 100,
        aquiferDepthM: 0,
        flowEastMS: 0,
        flowNorthMS: 0,
        flowUpMS: 0,
        flowSpeedMS: 0,
        flowVectorBodyMS: [0, 0, 0],
        warmthK: climate.warmthK,
        saltGKg: 0,
        clearnessM: 0,
        iceThicknessM: 0,
        iceCoverShare: 0,
        ice: emptyIce,
        level: lvl,
        current: emptyCurrent,
        wave: emptyWave,
        column: emptyColumn,
        ways: waysWaterAt(false, 'none', refLiquid, 0, 0, 0, 0, 0),
        particles: particlesWaterAt(false, refLiquid, refDensity, 0, emptyWave, 0),
        sound: soundWaterAt(false, refDensity, world.pressurePa, world.gravityMS2, 0, 0, 0, emptyWave),
        harbour: harbourAt(false, 0, 0, 0, 0, 0, 0, 0, 0),
        happening: waterHappeningAt(0, 0, sched, 0),
        why: 'No stable liquid phase for this world warmth, pressure and volatile share',
      });
    }

    const pool = inland.kind === 'none'
      ? tidePoolAt(bedFn, lvl.seaStillLevelM, lvl.tide, dir, east, north, world.radiusM)
      : { hasPool: false, poolLevelM: lvl.stillLevelM, poolDepthM: 0 };

    const effectiveStillM = pool.hasPool
      ? pool.poolLevelM
      : inland.kind !== 'none' && inland.baseLevelM + lvl.floodOffsetM > lvl.seaStillLevelM
        ? inland.baseLevelM + lvl.floodOffsetM
        : lvl.seaStillLevelM;

    const effectiveBedM = (inland.kind === 'river' || inland.kind === 'lake') && inland.baseDepthM > 0
      ? Math.min(bedHereM, effectiveStillM - Math.max(0, inland.baseDepthM + lvl.floodOffsetM * smooth(0, 0.35, inland.baseDepthM)))
      : bedHereM;

    const preWaveDepthM = Math.max(0, effectiveStillM - effectiveBedM);
    const windSpeedMS = Math.hypot(climate.windEastMS, climate.windNorthMS);

    const ice = iceAt(
      worldLiquid,
      dir,
      world.radiusM,
      climate.warmthK,
      refSalt,
      geothermalWm2,
      windSpeedMS,
      preWaveDepthM,
      world.pressurePa,
      world.seed,
      footprintM,
    );

    const airDensityKgM3 = world.pressurePa > 10
      ? clamp(world.pressurePa / (287 * Math.max(climate.warmthK, 60)), 0, 80)
      : 0;
    const gas: GasOverLiquid = {
      densityKgM3: airDensityKgM3,
      kinematicViscosityM2S: airDensityKgM3 > 1e-4 ? clamp(1.8e-5 / airDensityKgM3, 5e-7, 1e-2) : 1.5e-5,
    };

    const fetchM = fetchOf(
      { radiusM: world.radiusM, waterShare: world.waterShare, bedAt: bedFn },
      dir,
      east,
      north,
      effectiveStillM,
      climate.windEastMS,
      climate.windNorthMS,
      pool.hasPool ? 'pool' : inland.kind,
      pool.hasPool ? 4 : inland.distanceToEdgeM,
    );
    const swells = inland.kind === 'none' && !pool.hasPool
      ? swellsAt(dir, windBeltsOfWorld(), world.waterShare, climate.inlandShare, world.gravityMS2, airDensityKgM3, worldLiquid)
      : [];

    const wave = waterWavesAt(dir, {
      seed: world.seed,
      radiusM: world.radiusM,
      gravityMS2: world.gravityMS2,
      liquid: worldLiquid,
      liquidDensityKgM3: refDensity,
      gas,
      windEastMS: climate.windEastMS,
      windNorthMS: climate.windNorthMS,
      fetchM,
      durationHours: 24,
      stillLevelM: effectiveStillM,
      bedHeightM: effectiveBedM,
      bedGradEast,
      bedGradNorth,
      swells,
      iceCalmShare: ice.shortWaveCalmShare,
      iceCoverShare: ice.coverShare,
      footprintM,
      localEastOffsetM: 0,
      localNorthOffsetM: 0,
      bodyPositionM: bodyPosM,
    }, momentNow);

    const oscSurfaceM = effectiveStillM + (wave.heightM - wave.swashDepthM);
    const surfaceDepthM = Math.max(0, oscSurfaceM - effectiveBedM) + wave.swashDepthM;
    const freeSurfaceM = effectiveBedM + surfaceDepthM;
    const surfacePresent = surfaceDepthM > 1e-5;

    let bodyKind: WaterBodyKind = 'none';
    if (surfacePresent) {
      if (pool.hasPool) bodyKind = 'pool';
      else if (inland.kind === 'river' && inland.baseLevelM + lvl.floodOffsetM > lvl.seaStillLevelM) bodyKind = 'river';
      else if ((inland.kind === 'lake' || inland.kind === 'closed-sea') && inland.baseLevelM + lvl.floodOffsetM > lvl.seaStillLevelM) bodyKind = 'lake';
      else bodyKind = 'sea';
    } else if ((query.includeGroundWater ?? true) && worldLiquid.kind !== 'lava' && world.waterShare > 0 && climate.rainMYr > 0.03) {
      bodyKind = 'ground-water';
    }

    const aquiferDepthM = bodyKind === 'ground-water'
      ? Math.max(0.4, 18 * sat(climate.rainMYr / 0.8) * smooth(0.8, 0.05, gradMag))
      : 0;
    const present = surfacePresent || bodyKind === 'ground-water';
    const effectiveDepthM = surfacePresent ? surfaceDepthM : aquiferDepthM;
    const actualSurfaceM = surfacePresent ? freeSurfaceM : effectiveBedM;

    const localLiquidRecord = (inland.kind === 'closed-sea' && inland.salty) || refSalt >= 80
      ? LIQUID_RECORDS.brine
      : worldLiquid;

    const surfaceLiquidWarmthK = surfacePresent
      ? Math.max(freezingWarmthK(localLiquidRecord, refSalt), climate.warmthK)
      : climate.warmthK;

    const starInfo = illuminationAt(world, dir, momentNow);
    const oxygenGasShare = world.gases?.o2 ?? 0;
    const matter = openWaterMatter(
      localLiquidRecord,
      surfaceLiquidWarmthK,
      oxygenGasShare,
      world.haze ?? 0.1,
      world.hazeKind,
      effectiveDepthM,
      riverInfluenceShare,
    );

    const column = depthColumnAt({
      seed: world.seed,
      dir,
      liquid: localLiquidRecord,
      matter,
      totalDepthM: surfacePresent ? surfaceDepthM : 0,
      queryDepthM: surfacePresent ? subDepthM : 0,
      surfacePressurePa: world.pressurePa,
      surfaceWarmthK: surfaceLiquidWarmthK,
      surfaceSaltGKg: refSalt,
      surfacePh: basePh,
      hasOxygen: oxygenGasShare > 0.005 || (world.oxygenMgKg ?? 0) > 0.5,
      riverFreshShare: bodyKind === 'river' || bodyKind === 'lake' ? 1 : riverInfluenceShare,
      gravityMS2: world.gravityMS2,
      windSpeedMS,
      dayS: world.dayS,
      lockedToStar,
      starWarmthK: starInfo.starWarmthK,
      starFluxWm2: starInfo.starFluxWm2,
      starCosineZenith: starInfo.starCosineZenith,
      iceThicknessM: surfacePresent ? ice.thicknessM : 0,
      iceLightTransmissionShare: surfacePresent ? ice.lightTransmissionShare : 0,
      bodyKind,
      shelterShare: sat(0.2 + 1.8 * gradMag + 0.5 * climate.inlandShare),
      imaginedLife: !!world.imaginedLife,
      crust,
    }, momentNow);

    const climatePlusE = climateFn(dirPlusE);
    const climateMinusE = climateFn(dirMinusE);
    const climatePlusN = climateFn(dirPlusN);
    const climateMinusN = climateFn(dirMinusN);
    const warmthGradE = (climatePlusE.warmthK - climateMinusE.warmthK) / (2 * gradStepM);
    const warmthGradN = (climatePlusN.warmthK - climateMinusN.warmthK) / (2 * gradStepM);
    const evapFactor = (c: LocalClimateSample) => 0.03 * Math.exp(0.04 * clamp(c.warmthK - 288, -30, 20)) - 0.04 * c.rainMYr;
    const saltGradE = refSalt * (evapFactor(climatePlusE) - evapFactor(climateMinusE)) / (2 * gradStepM);
    const saltGradN = refSalt * (evapFactor(climatePlusN) - evapFactor(climateMinusN)) / (2 * gradStepM);

    const strait = bodyKind === 'sea' && surfaceDepthM > 2 && surfaceDepthM < 1800
      ? measureStrait(dir, world.radiusM, effectiveStillM, bedFn)
      : { constriction: 1, axisEast: 1, axisNorth: 0 };

    const current = surfacePresent
      ? currentAt(dir, {
          seed: world.seed,
          radiusM: world.radiusM,
          gravityMS2: world.gravityMS2,
          dayS: world.dayS,
          airDensityKgM3,
          liquid: localLiquidRecord,
          liquidDensityKgM3: column.densityKgM3,
          totalDepthM: surfaceDepthM,
          queryDepthM: subDepthM,
          windEastMS: climate.windEastMS,
          windNorthMS: climate.windNorthMS,
          warmthK: column.warmthK,
          warmthGradEastPerM: warmthGradE,
          warmthGradNorthPerM: warmthGradN,
          saltGKg: column.saltGKg,
          saltGradEastPerM: saltGradE,
          saltGradNorthPerM: saltGradN,
          climateGyreWarmingK: climate.currentWarmingK,
          bedGradEast,
          bedGradNorth,
          straitConstriction: strait.constriction,
          straitAxisEast: strait.axisEast,
          straitAxisNorth: strait.axisNorth,
          iceCoverShare: ice.coverShare,
          tide: lvl.tide,
          inland: pool.hasPool ? { ...inland, kind: 'pool' } : inland,
        })
      : bodyKind === 'ground-water'
        ? groundFlowAt(dir, gradStepM, [dirPlusE, dirMinusE, dirPlusN, dirMinusN].map(d => waterTableHeightM(bedFn(d), lvl.seaStillLevelM, climateFn(d), NO_INLAND)))
        : STILL;

    const isSeaCoast = bodyKind === 'sea' && climate.inlandShare > 0.08 && climate.inlandShare < 0.92;
    const ways = waysWaterAt(
      present,
      bodyKind,
      localLiquidRecord,
      surfacePresent ? surfaceDepthM : 0,
      surfacePresent ? ice.thicknessM : 0,
      surfacePresent ? ice.coverShare : 0,
      current.surfaceEastMS,
      current.surfaceNorthMS,
    );
    const particles = particlesWaterAt(
      surfacePresent,
      localLiquidRecord,
      column.densityKgM3,
      windSpeedMS,
      wave,
      column.vent.strength,
    );
    const sound = soundWaterAt(
      surfacePresent,
      column.densityKgM3,
      world.pressurePa,
      world.gravityMS2,
      surfacePresent ? surfaceDepthM : 0,
      current.speedMS,
      surfacePresent ? ice.coverShare : 0,
      wave,
    );
    const harbour = harbourAt(
      isSeaCoast,
      surfacePresent ? surfaceDepthM : 0,
      climate.inlandShare,
      wave.significantHeightM,
      lvl.tide.equilibriumRangeM,
      effectiveStillM,
      surfacePresent ? ice.coverShare : 0,
      riverInfluenceShare,
      climate.rainMYr,
    );

    const finalSalt = bodyKind === 'ground-water'
      ? Math.min(2.5, 0.15 + 0.4 * sat(1 - climate.rainMYr))
      : surfacePresent
        ? column.saltGKg
        : 0;

    const why = !present
      ? `Dry ground at ${bedHereM.toFixed(1)} m above still level ${effectiveStillM.toFixed(1)} m`
      : bodyKind === 'ground-water'
        ? `Aquifer table at ${lvl.waterTableM.toFixed(1)} m (${(effectiveBedM - lvl.waterTableM).toFixed(1)} m below ground)`
        : `${bodyKind} of ${localLiquidRecord.id} (${surfaceDepthM.toFixed(2)} m deep, tide ${lvl.tide.heightM.toFixed(2)} m, wave ${wave.heightM.toFixed(2)} m, zone ${column.zone})`;

    return succeeded({
      present,
      surfacePresent,
      bodyKind,
      liquid: present ? localLiquidRecord.kind : null,
      liquidRecord: present ? localLiquidRecord : null,
      bedHeightM: effectiveBedM,
      stillLevelM: effectiveStillM,
      surfaceLevelM: actualSurfaceM,
      depthM: effectiveDepthM,
      waterTableM: lvl.waterTableM,
      aquiferDepthM,
      flowEastMS: current.eastMS,
      flowNorthMS: current.northMS,
      flowUpMS: current.upMS,
      flowSpeedMS: current.speedMS,
      flowVectorBodyMS: current.vectorBodyMS,
      warmthK: surfacePresent ? column.warmthK : climate.warmthK,
      saltGKg: finalSalt,
      clearnessM: surfacePresent ? column.optics.clearnessM : 0,
      iceThicknessM: surfacePresent ? ice.thicknessM : 0,
      iceCoverShare: surfacePresent ? ice.coverShare : 0,
      ice,
      level: lvl,
      current,
      wave,
      column,
      ways,
      particles,
      sound,
      harbour,
      get happening() {
        return waterHappeningAt(lvl.stormSurgeM, lvl.floodOffsetM, tideScheduleAt(world.system, world.bodyId, dir, momentNow), climate.rainMYr);
      },
      why,
    });
  };

  const floatFn = (body: FloatingBodyRecord, query: WaterPlaceQuery, momentNow: Moment): Result<BuoyancyReading, WatersFault> => {
    let maxSpanM = 0.25;
    for (const part of body.parts) {
      maxSpanM = Math.max(
        maxSpanM,
        Math.abs(part.offsetEastM) + Math.max(part.halfEastM, 0),
        Math.abs(part.offsetNorthM) + Math.max(part.halfNorthM, 0),
      );
    }
    const readingRes = at({ ...query, footprintM: query.footprintM ?? Math.max(0.5, 2 * maxSpanM), subSurfaceDepthM: 0 }, momentNow);
    if (!readingRes.ok) return readingRes;
    const r = readingRes.value;
    return floatBody(body, {
      present: r.surfacePresent,
      surfaceLevelM: r.surfaceLevelM,
      depthM: r.depthM,
      densityKgM3: r.column.densityKgM3,
      warmthK: r.warmthK,
      surfacePressurePa: world.pressurePa,
      gravityMS2: world.gravityMS2,
      waveSlopeEast: r.wave.slopeEast,
      waveSlopeNorth: r.wave.slopeNorth,
      dominantWavelengthM: r.wave.peakWavelengthM,
      significantWaveHeightM: r.wave.significantHeightM,
      currentEastMS: r.current.surfaceEastMS,
      currentNorthMS: r.current.surfaceNorthMS,
    });
  };

  const annualBudgetFn = (stepsInYear = 24): AnnualWaterBudget => {
    const sampleCount = 120;
    let seaDepthSum = 0;
    let seaNodes = 0;
    let landRainSum = 0;
    let landNodes = 0;
    for (let i = 0; i < sampleCount; i++) {
      const z = 1 - (2 * i + 1) / sampleCount;
      const lon = i * 2.399963229728653;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      const d: Vector3 = [r * Math.cos(lon), r * Math.sin(lon), z];
      const h = bedFn(d);
      const c = climateFn(d);
      if (h < 0) {
        seaDepthSum += -h;
        seaNodes++;
      } else {
        landRainSum += c.rainMYr;
        landNodes++;
      }
    }
    const meanOceanDepthM = seaNodes > 0 ? seaDepthSum / seaNodes : 2500;
    const meanLandRainMYr = landNodes > 0 ? landRainSum / landNodes : 0.75;

    let riverToSeaM3S = 0;
    if (world.rivers && world.rivers.length >= RIVER_STRIDE) {
      const n = Math.floor(world.rivers.length / RIVER_STRIDE);
      const starts = new Set<string>();
      for (let i = 0; i < n; i++) {
        const o = i * RIVER_STRIDE;
        starts.add(`${world.rivers[o]},${world.rivers[o + 1]},${world.rivers[o + 2]}`);
      }
      for (let i = 0; i < n; i++) {
        const o = i * RIVER_STRIDE;
        const endKey = `${world.rivers[o + 3]},${world.rivers[o + 4]},${world.rivers[o + 5]}`;
        if (!starts.has(endKey) && world.rivers[o + 7]! <= 0.5) {
          riverToSeaM3S += world.rivers[o + 9]!;
        }
      }
    }

    const chosen = chooseWorldLiquid({
      warmthK: world.warmthK,
      localWarmthK: world.warmthK,
      pressurePa: world.pressurePa,
      waterShare: world.waterShare,
      saltGKg: baseOpenSeaSaltGKg,
      gases: world.gases,
      hazeKind: world.hazeKind,
      geothermalHeatWm2: world.crustHeatWm2 ?? EARTH_HEAT_WM2,
      override: world.liquidOverride,
    }) ?? LIQUID_RECORDS.water;
    const rho = liquidDensityKgM3(chosen, world.warmthK, baseOpenSeaSaltGKg, world.pressurePa);

    return annualWaterBudget({
      seed: world.seed,
      radiusM: world.radiusM,
      gravityMS2: world.gravityMS2,
      ageGyr: world.ageGyr,
      tiltRad: world.tiltRad,
      lockedToStar,
      waterShare: world.waterShare,
      warmthK: world.warmthK,
      pressurePa: world.pressurePa,
      liquidDensityKgM3: rho,
      system: world.system,
      bodyId: world.bodyId,
    }, meanOceanDepthM, riverToSeaM3S, meanLandRainMYr, stepsInYear);
  };

  return succeeded({
    world,
    at,
    float: floatFn,
    annualBudget: annualBudgetFn,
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
