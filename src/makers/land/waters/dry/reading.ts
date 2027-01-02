import { iceGrip } from '../../../../core/physics/matter/ice-bearing';
import { eastNorthAt } from '../compass';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { NO_PARTS, currentAt, type CurrentReading } from '../sea/currents';
import { depthColumnAt } from '../depth';
import type { CrustSeamAtPlace } from '../sea/zones';
import {
  harbourAt,
  particlesWaterAt,
  soundWaterAt,
  waterHappeningAt,
} from '../givers';
import { iceAt } from '../sea/ice';
import type { InlandWaterHit, LevelReading } from '../sea/level';
import type { LiquidRecord } from '../liquids';
import { tideScheduleAt } from '../sea/tides';
import { waterWavesAt } from '../sea/waves';
import type { LocalClimateSample, WaterReading, WatersWorld } from '../face';

export const STILL_CURRENT: CurrentReading = {
  eastMS: 0,
  northMS: 0,
  upMS: 0,
  speedMS: 0,
  vectorBodyMS: [0, 0, 0],
  surfaceEastMS: 0,
  surfaceNorthMS: 0,
  ekmanDepthM: 0,
  straitBoost: 1,
  frontShare: 0,
  parts: NO_PARTS,
};

// source: Darcy's law q = -K grad h, K = 1.5e-5 m/s of a fine clean sand (Freeze and Cherry 1979, table 2.2); OURS: one K for all rock, until the rock of the place says its own.
const SAND_CONDUCTS_MS = 1.5e-5;

export function groundFlowAt(dir: Vector3, stepM: number, [plusE, minusE, plusN, minusN]: readonly number[]): CurrentReading {
  const [east, north] = eastNorthAt(dir);
  const eastMS = -SAND_CONDUCTS_MS * (plusE! - minusE!) / (2 * stepM);
  const northMS = -SAND_CONDUCTS_MS * (plusN! - minusN!) / (2 * stepM);
  const vectorBodyMS: Vector3 = [
    east[0] * eastMS + north[0] * northMS,
    east[1] * eastMS + north[1] * northMS,
    east[2] * eastMS + north[2] * northMS,
  ];
  return { ...STILL_CURRENT, eastMS, northMS, speedMS: Math.hypot(eastMS, northMS), vectorBodyMS };
}

export function dryWaterReading(spec: {
  readonly world: WatersWorld;
  readonly dir: Vector3;
  readonly refLiquid: LiquidRecord;
  readonly refDensity: number;
  readonly bedHereM: number;
  readonly bedGradEast: number;
  readonly bedGradNorth: number;
  readonly climate: LocalClimateSample;
  readonly geothermalWm2: number;
  readonly basePh: number;
  readonly lockedToStar: boolean;
  readonly footprintM: number;
  readonly lvl: LevelReading;
  readonly inland: InlandWaterHit;
  readonly crust: CrustSeamAtPlace | undefined;
  readonly momentNow: Moment;
}): WaterReading {
  const {
    world, dir, refLiquid, refDensity, bedHereM, bedGradEast, bedGradNorth,
    climate, geothermalWm2, basePh, lockedToStar, footprintM, lvl, inland, crust, momentNow,
  } = spec;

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

  return {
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
    iceCarriesKg: 0,
    iceGrip: iceGrip(climate.warmthK),
    ice: emptyIce,
    level: lvl,
    current: emptyCurrent,
    wave: emptyWave,
    column: emptyColumn,
    particles: particlesWaterAt(false, refLiquid, refDensity, 0, emptyWave, 0),
    sound: soundWaterAt(false, refDensity, world.pressurePa, world.gravityMS2, 0, 0, 0, emptyWave),
    harbour: harbourAt(false, 0, 0, 0, 0, 0, 0, 0, 0),
    // source: a level 10 page of a dry world in Node, 5.2 s of its 6.7 s went into the next tides of 660 places whose ground never reads them
    get happening() { return waterHappeningAt(0, 0, tideScheduleAt(world.system, world.bodyId, dir, momentNow), 0); },
    why: 'No stable liquid phase for this world warmth, pressure and volatile share',
  };
}
