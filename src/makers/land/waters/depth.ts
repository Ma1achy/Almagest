import type { Moment } from '../../../universe/time/clock';
import { clamp, hash4, noise, smooth } from '../terrain-processes/noise';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { freezingWarmthK, liquidDensityKgM3, type LiquidRecord } from './liquids';
import { opticsAtDepth, type DepthOpticsReading, type DissolvedMatter } from './light/optics';
import {
  dailyClimbingLayerDepthM,
  seaHabitability,
  ventAtCrustSeam,
  wildSeaZone,
  type CrustSeamAtPlace,
  type GrownSeaConditions,
  type SeaHabitability,
  type VentReading,
} from './sea/zones';

export type WaterLayerKind =
  | 'ice-lid'
  | 'mixed'
  | 'thermocline'
  | 'halocline'
  | 'deep'
  | 'brine-pool'
  | 'vent-plume';

export type DepthZone =
  | 'dry'
  | 'ground-water'
  | 'river'
  | 'lake'
  | 'tide-pool'
  | 'under-ice'
  | 'littoral'
  | 'epipelagic'
  | 'mesopelagic'
  | 'bathypelagic'
  | 'abyssopelagic'
  | 'hadal'
  | 'brine-pool'
  | 'hydrothermal-vent';

export type WildSeaZone =
  | 'none'
  | 'shallows'
  | 'stalks'
  | 'rafts'
  | 'twilight'
  | 'climb'
  | 'open'
  | 'dark'
  | 'vents'
  | 'brine'
  | 'ice'
  | 'soda'
  | 'purple'
  | 'skin';

export interface DepthColumnInput {
  readonly seed: number;
  readonly dir: Vector3;
  readonly liquid: LiquidRecord;
  readonly matter: DissolvedMatter;
  readonly totalDepthM: number;
  readonly queryDepthM: number;
  readonly surfacePressurePa: number;
  readonly surfaceWarmthK: number;
  readonly surfaceSaltGKg: number;
  readonly surfacePh: number;
  readonly hasOxygen: boolean;
  readonly riverFreshShare: number;
  readonly gravityMS2: number;
  readonly windSpeedMS: number;
  readonly dayS: number;
  readonly lockedToStar: boolean;
  readonly starWarmthK: number;
  readonly starFluxWm2: number;
  readonly starCosineZenith: number;
  readonly iceThicknessM: number;
  readonly iceLightTransmissionShare: number;
  readonly bodyKind: 'none' | 'sea' | 'lake' | 'river' | 'pool' | 'ground-water';
  readonly shelterShare: number;
  readonly imaginedLife: boolean;
  readonly crust?: CrustSeamAtPlace;
}

export interface DepthColumnReading {
  readonly depthM: number;
  readonly clearanceAboveFloorM: number;
  readonly pressurePa: number;
  readonly pressureBar: number;
  readonly densityKgM3: number;
  readonly warmthK: number;
  readonly saltGKg: number;
  readonly oxygenShare: number;
  readonly calciteSaturation: number;
  readonly mixedLayerDepthM: number;
  readonly dailyClimbLayerDepthM: number | null;
  readonly sealedByHighPressureIce: boolean;
  readonly layer: WaterLayerKind;
  readonly zone: DepthZone;
  readonly wildZone: WildSeaZone;
  readonly habitability: SeaHabitability;
  readonly grownConditions: GrownSeaConditions | null;
  readonly vent: VentReading;
  readonly optics: DepthOpticsReading;
}

// source: high-pressure Ice VI / VII phase boundary ~ 2.2 GPa sealing ultra-deep water oceans from silicate mantle, alien/world.rs
const HIGH_PRESSURE_ICE_SEAL_PA = 2.2e9;

export function depthColumnAt(input: DepthColumnInput, at: Moment): DepthColumnReading {
  const totalDepthM = Math.max(0, input.totalDepthM);
  const z = clamp(input.queryDepthM, 0, totalDepthM);
  const clearanceM = Math.max(0, totalDepthM - z);
  const freezeK = freezingWarmthK(input.liquid, input.surfaceSaltGKg);

  const mixedLayerDepthM = input.iceThicknessM > 0.2
    ? Math.min(18, 0.3 * totalDepthM)
    : Math.min(totalDepthM, 12 + 3.2 * input.windSpeedMS);

  // source: vertical ocean thermocline profile warm_at(z) from src/makers/life/alien-seas/rust/planet-ocean/src/alien/world.rs
  let baseWarmthK = input.surfaceWarmthK;
  if (input.liquid.kind === 'lava') {
    baseWarmthK = input.surfaceWarmthK + 140 * smooth(0, Math.max(totalDepthM, 5), z);
  } else if (input.iceThicknessM > 0.15) {
    baseWarmthK = freezeK + Math.min(2.8, 0.004 * z);
  } else if (input.liquid.kind === 'methane') {
    const deepMethaneK = Math.max(91.0, input.surfaceWarmthK - 3.5);
    baseWarmthK = deepMethaneK + (input.surfaceWarmthK - deepMethaneK) * Math.exp(-Math.pow(Math.max(0, z - mixedLayerDepthM) / 180, 1.2));
  } else {
    const topC = Math.max(freezeK - 273.15, input.surfaceWarmthK - 273.15);
    const abyssalC = Math.min(topC, clamp(topC - 16.0, -1.5, 3.5));
    const belowMixed = Math.max(0, z - mixedLayerDepthM);
    baseWarmthK = 273.15 + abyssalC + (topC - abyssalC) * Math.exp(-Math.pow(belowMixed / 320, 1.3));
  }

  const surfaceDensity = liquidDensityKgM3(input.liquid, input.surfaceWarmthK, input.surfaceSaltGKg, input.surfacePressurePa);
  const iceLoadPa = (input.liquid.kind === 'methane' ? 515 : 917) * input.gravityMS2 * Math.max(0, input.iceThicknessM);
  const approxPressurePa = input.surfacePressurePa + iceLoadPa + surfaceDensity * input.gravityMS2 * z;
  const compressibleMeanDensity = 0.5 * (
    surfaceDensity + liquidDensityKgM3(input.liquid, baseWarmthK, input.surfaceSaltGKg, approxPressurePa)
  );
  const pressurePa = input.surfacePressurePa + iceLoadPa + compressibleMeanDensity * input.gravityMS2 * z;
  const bottomPressurePa = input.surfacePressurePa + iceLoadPa + compressibleMeanDensity * input.gravityMS2 * totalDepthM;
  const sealed = (input.liquid.kind === 'water' || input.liquid.kind === 'brine') && bottomPressurePa >= HIGH_PRESSURE_ICE_SEAL_PA;

  const vent = ventAtCrustSeam(input.dir, totalDepthM, z, input.crust, sealed, input.seed);
  const warmthK = baseWarmthK + vent.plumeWarmingK;

  // source: river/melt surface halocline lens + floor brine pool in deep closed depressions (alien/brine.rs)
  const freshLensFactor = input.riverFreshShare * Math.exp(-z / 12);
  const brineHollow = totalDepthM > 350 && clearanceM < 18
    && noise(input.dir[0] * 48, input.dir[1] * 48, input.dir[2] * 48, input.seed + 1310) < -0.56
    && input.surfaceSaltGKg > 10;
  const saltGKg = brineHollow
    ? Math.min(260, input.surfaceSaltGKg + 185)
    : Math.max(0, input.surfaceSaltGKg * (1 - 0.85 * freshLensFactor) + 0.4 * smooth(100, 1500, z) * (input.surfaceSaltGKg > 5 ? 1 : 0));

  const densityKgM3 = liquidDensityKgM3(input.liquid, warmthK, saltGKg, pressurePa);
  const optics = opticsAtDepth(
    input.liquid,
    input.matter,
    z,
    input.starWarmthK,
    input.starFluxWm2,
    input.starCosineZenith,
    input.iceLightTransmissionShare,
    warmthK,
  );

  let layer: WaterLayerKind = 'mixed';
  if (input.iceThicknessM > 0.05 && z < input.iceThicknessM) layer = 'ice-lid';
  else if (vent.active && clearanceM < 35) layer = 'vent-plume';
  else if (brineHollow) layer = 'brine-pool';
  else if (freshLensFactor > 0.2 && z < 18) layer = 'halocline';
  else if (z <= mixedLayerDepthM) layer = 'mixed';
  else if (z <= mixedLayerDepthM + 650) layer = 'thermocline';
  else layer = 'deep';

  let zone: DepthZone = 'dry';
  if (input.bodyKind === 'none' || totalDepthM <= 0) zone = 'dry';
  else if (input.bodyKind === 'ground-water') zone = 'ground-water';
  else if (input.bodyKind === 'river') zone = 'river';
  else if (input.bodyKind === 'lake') zone = 'lake';
  else if (input.bodyKind === 'pool') zone = 'tide-pool';
  else if (vent.active && clearanceM < 45) zone = 'hydrothermal-vent';
  else if (brineHollow) zone = 'brine-pool';
  else if (input.iceThicknessM > 0.25 && z < 50) zone = 'under-ice';
  else if (totalDepthM < 12) zone = 'littoral';
  else if (optics.surfaceShare >= 0.01 && z < 220) zone = 'epipelagic';
  else if (optics.surfaceShare >= 1e-6 && z < 1000) zone = 'mesopelagic';
  else if (z < 4000) zone = 'bathypelagic';
  else if (z < 6000 || input.crust?.boundaryKind !== 'meeting') zone = 'abyssopelagic';
  else zone = 'hadal';

  const climbDepthM = input.bodyKind === 'sea'
    ? dailyClimbingLayerDepthM(input.dayS, input.lockedToStar, optics.minAttenuationPerM, totalDepthM, input.iceThicknessM, at)
    : null;

  const geothermalHeatWm2 = input.crust?.heatWm2 ?? 0.087;
  const habitability = seaHabitability(
    input.liquid,
    totalDepthM,
    input.surfaceWarmthK,
    input.surfacePressurePa,
    input.surfaceSaltGKg,
    input.iceThicknessM,
    input.starFluxWm2,
    geothermalHeatWm2,
    sealed,
    input.imaginedLife,
  );

  // source: src/makers/life/alien-seas/rust/planet-ocean/src/alien/plan.rs Sea::new oxygen, calcite lysocline, productivity & seed
  const warmC = warmthK - 273.15;
  const oxygenShare = input.hasOxygen
    ? clamp(1.0 - 0.012 * (warmC - 15.0), 0.5, 1.4) * (1.0 - 0.5 * smooth(200, 1000, z))
    : 0.004;
  const calciteSaturation = smooth(7.3, 8.1, input.surfacePh) * (1.0 - 0.75 * smooth(500, 3500, z))
    + 0.6 * smooth(8.6, 10.0, input.surfacePh);
  const surfaceProductivity = 0.3
    * Math.pow(Math.max(input.matter.chlorophyllMgM3, 0.005) / 0.2, 0.55)
    * Math.sqrt(Math.min(1.5, (input.starFluxWm2 * input.iceLightTransmissionShare) / 1361));

  const depthSeed = hash4(
    input.seed,
    Math.floor(Math.log(Math.max(z, 1)) * 6),
    Math.round(input.dir[0] * 64) + 128,
    Math.round(input.dir[2] * 64) + 128,
  );
  const grownConditions: GrownSeaConditions | null = totalDepthM > 0
    ? {
        seed: depthSeed,
        light: (input.starFluxWm2 / 1361) * optics.surfaceShare,
        best: optics.bestWavelengthNm,
        see: optics.clearnessM,
        depth: Math.max(0.3, z),
        clear: Math.max(0.5, clearanceM),
        bar: pressurePa / 1e5,
        T: warmC,
        oxygen: oxygenShare,
        lime: calciteSaturation,
        grown: surfaceProductivity,
        spring: vent.strength,
        shelter: clamp(input.shelterShare, 0, 1),
        roof: input.iceThicknessM > 0.15,
      }
    : null;

  const wildZone = grownConditions
    ? wildSeaZone(habitability, grownConditions, input.surfacePh, input.hasOxygen, brineHollow, climbDepthM)
    : 'none';

  return {
    depthM: z,
    clearanceAboveFloorM: clearanceM,
    pressurePa,
    pressureBar: pressurePa / 1e5,
    densityKgM3,
    warmthK,
    saltGKg,
    oxygenShare,
    calciteSaturation,
    mixedLayerDepthM,
    dailyClimbLayerDepthM: climbDepthM,
    sealedByHighPressureIce: sealed,
    layer,
    zone,
    wildZone,
    habitability,
    grownConditions,
    vent,
    optics,
  };
}
