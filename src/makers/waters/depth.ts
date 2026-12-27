import { phase, rate, type Moment } from '../../universe/time/clock';
import { clamp, hash4, noise, sat, smooth } from '../land/noise';
import type { Vector3 } from '../../core/light/sunlight';
import { boilingWarmthK, freezingWarmthK, liquidDensityKgM3, type LiquidRecord } from './liquids';
import { opticsAtDepth, type DepthOpticsReading, type DissolvedMatter } from './light/optics';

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

export type SeaUninhabitableReason =
  | 'no-sea'
  | 'frozen'
  | 'boiled'
  | 'too-hot-for-molecules'
  | 'no-light-and-no-vents'
  | 'non-aqueous-without-imagined';

export type SeaHabitability =
  | { readonly habitable: true; readonly growsImagined: boolean }
  | { readonly habitable: false; readonly growsImagined: false; readonly reason: SeaUninhabitableReason };

// source: src/makers/alien-seas/core/planet-ocean/src/alien/plan.rs Sea JSON contract for life-core/sea.ts
export interface GrownSeaConditions {
  readonly seed: number;
  readonly light: number;
  readonly best: number;
  readonly see: number;
  readonly depth: number;
  readonly clear: number;
  readonly bar: number;
  readonly T: number;
  readonly oxygen: number;
  readonly lime: number;
  readonly grown: number;
  readonly spring: number;
  readonly shelter: number;
  readonly roof: boolean;
}

export interface CrustSeamAtPlace {
  readonly heatWm2: number;
  readonly boundaryKind: 'none' | 'parting' | 'meeting' | 'sliding';
  readonly boundaryDistanceKm: number;
  readonly boundarySpeedMmYr: number;
  readonly ventDistanceKm?: number;
}

export interface VentReading {
  readonly active: boolean;
  readonly strength: number;
  readonly fluidWarmthK: number;
  readonly plumeWarmingK: number;
}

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

// source: daily vertical migration tracking isolume keep = 3e-6 at max swim speed 0.055 m/s, src/makers/alien-seas/core/planet-ocean/src/alien/daily.rs
export function dailyClimbingLayerDepthM(
  dayS: number,
  lockedToStar: boolean,
  attenuationPerM: number,
  totalDepthM: number,
  iceThicknessM: number,
  at: Moment,
): number | null {
  if (lockedToStar || !(dayS > 60 && Number.isFinite(dayS)) || totalDepthM < 45 || iceThicknessM > 2.5 || attenuationPerM > 2) {
    return null;
  }
  const k = Math.max(attenuationPerM, 0.008);
  const topM = 10;
  const deepM = Math.min(totalDepthM - 4, 750);
  if (deepM <= topM + 5) return null;

  const keepShare = 3e-6;
  const paceMS = 0.055;
  const noonSin = 0.87;
  const hourNow = 24 * phase(at, rate(dayS));

  const lightAbove = (hour24: number): number => {
    const h = noonSin * Math.sin(((hour24 / 24) - 0.25) * 2 * Math.PI);
    const deg = Math.asin(clamp(h, -1, 1)) * 180 / Math.PI;
    return Math.max(1e-8, deg > 0 ? 1.6e-3 + 0.95 * h : 1.6e-3 * Math.pow(10, deg / 3.6));
  };
  const targetDepth = (hour24: number): number => clamp(Math.log(lightAbove(hour24) / keepShare) / k, topM, deepM);

  const dtHours = 1 / 12;
  const maxStepM = paceMS * (dayS / 24) * dtHours;
  const startHour = -24;
  const stepsCount = Math.floor((hourNow - startHour) / dtHours);
  let z = targetDepth(12);
  let prev = z;
  for (let i = 1; i <= stepsCount + 1; i++) {
    prev = z;
    const hWrapped = (((startHour + i * dtHours) % 24) + 24) % 24;
    const want = targetDepth(hWrapped);
    z += clamp(want - z, -maxStepM, maxStepM);
  }
  const frac = ((hourNow - startHour) / dtHours) - stepsCount;
  return prev + (z - prev) * frac;
}

export function ventAtCrustSeam(
  dir: Vector3,
  totalDepthM: number,
  queryDepthM: number,
  crust: CrustSeamAtPlace | undefined,
  sealed: boolean,
  seed: number,
): VentReading {
  if (sealed || totalDepthM < 15 || !crust) {
    return { active: false, strength: 0, fluidWarmthK: 0, plumeWarmingK: 0 };
  }
  let seamProximity = 0;
  let speedFactor = 0.4;
  const heatWm2 = crust.heatWm2;

  if (crust.boundaryKind === 'parting') {
    seamProximity = smooth(45, 4, crust.boundaryDistanceKm);
    speedFactor = clamp(crust.boundarySpeedMmYr / 45, 0.25, 2.5);
  } else if (crust.boundaryKind === 'meeting') {
    seamProximity = 0.55 * smooth(120, 35, Math.abs(crust.boundaryDistanceKm - 110));
    speedFactor = clamp(crust.boundarySpeedMmYr / 60, 0.2, 2.0);
  }
  if (crust.ventDistanceKm !== undefined) {
    seamProximity = Math.max(seamProximity, smooth(18, 1.5, crust.ventDistanceKm));
  }

  const ventPatch = 0.5 + 0.5 * noise(dir[0] * 180, dir[1] * 180, dir[2] * 180, seed + 1207);
  const rawStrength = seamProximity * speedFactor * smooth(0.45, 0.85, ventPatch) * clamp(3.0 * heatWm2 / 0.087, 0.2, 6.0);
  const strength = rawStrength * smooth(0.04, 0.14, rawStrength) * smooth(15, 35, totalDepthM);
  if (strength <= 0) {
    return { active: false, strength: 0, fluidWarmthK: 0, plumeWarmingK: 0 };
  }
  const heightAboveFloorM = Math.max(0, totalDepthM - queryDepthM);
  const fluidWarmthK = 350 + 270 * sat(strength / 3.0);
  const plumeWarmingK = 18 * sat(strength / 2.5) * Math.exp(-heightAboveFloorM / 45);
  return {
    active: strength >= 0.05,
    strength,
    fluidWarmthK,
    plumeWarmingK,
  };
}

// source: src/makers/alien-seas/core/planet-ocean/src/alien/world.rs World::habitable & grows
export function seaHabitability(
  liquid: LiquidRecord,
  totalDepthM: number,
  surfaceWarmthK: number,
  surfacePressurePa: number,
  saltGKg: number,
  iceThicknessM: number,
  starFluxWm2: number,
  geothermalHeatWm2: number,
  sealedByHighPressureIce: boolean,
  imaginedLife: boolean,
): SeaHabitability {
  if (totalDepthM <= 0) {
    return { habitable: false, growsImagined: false, reason: 'no-sea' };
  }
  if (liquid.kind === 'lava') {
    return { habitable: false, growsImagined: false, reason: 'too-hot-for-molecules' };
  }
  if (liquid.kind === 'methane' && !imaginedLife) {
    return { habitable: false, growsImagined: false, reason: 'non-aqueous-without-imagined' };
  }
  const freezeK = freezingWarmthK(liquid, saltGKg);
  const boilK = boilingWarmthK(liquid, Math.max(surfacePressurePa, liquid.triplePressurePa));
  if (iceThicknessM <= 0 && surfaceWarmthK < freezeK - 0.5) {
    return { habitable: false, growsImagined: false, reason: 'frozen' };
  }
  if (surfacePressurePa >= liquid.triplePressurePa && surfaceWarmthK >= boilK) {
    return { habitable: false, growsImagined: false, reason: 'boiled' };
  }
  if (surfaceWarmthK > 395) {
    return { habitable: false, growsImagined: false, reason: 'too-hot-for-molecules' };
  }
  const enoughLight = iceThicknessM < 3.0 && starFluxWm2 > 5.0;
  const enoughVents = geothermalHeatWm2 > 0.02 && !sealedByHighPressureIce;
  if (!enoughLight && !enoughVents) {
    return { habitable: false, growsImagined: false, reason: 'no-light-and-no-vents' };
  }
  return { habitable: true, growsImagined: imaginedLife };
}

export function wildSeaZone(
  habitability: SeaHabitability,
  conditions: GrownSeaConditions,
  surfacePh: number,
  hasOxygen: boolean,
  hasBrinePool: boolean,
  climbingDepthM: number | null,
): WildSeaZone {
  if (!habitability.habitable) return 'none';
  if (conditions.roof && conditions.depth < 60) return 'ice';
  if (conditions.spring > 0.4 && conditions.clear < 50) return 'vents';
  if (hasBrinePool && conditions.clear < 25) return 'brine';
  if (surfacePh >= 9.2 && conditions.depth < 45) return 'soda';
  if (!hasOxygen && conditions.light > 1e-3 && conditions.depth < 45) return 'purple';
  if (conditions.depth < 3.5 && conditions.clear > 15) return 'skin';
  if (conditions.depth < 14 && conditions.clear < 14) return 'shallows';
  if (conditions.depth < 38 && conditions.clear < 25 && conditions.light > 0.02) return 'stalks';
  if (conditions.depth < 25 && conditions.clear >= 25 && conditions.shelter > 0.25) return 'rafts';
  if (climbingDepthM !== null && Math.abs(conditions.depth - climbingDepthM) < 45) return 'climb';
  if (conditions.light >= 1e-4) return conditions.clear < 35 ? 'twilight' : 'open';
  return 'dark';
}

export function depthColumnAt(input: DepthColumnInput, at: Moment): DepthColumnReading {
  const totalDepthM = Math.max(0, input.totalDepthM);
  const z = clamp(input.queryDepthM, 0, totalDepthM);
  const clearanceM = Math.max(0, totalDepthM - z);
  const freezeK = freezingWarmthK(input.liquid, input.surfaceSaltGKg);

  const mixedLayerDepthM = input.iceThicknessM > 0.2
    ? Math.min(18, 0.3 * totalDepthM)
    : Math.min(totalDepthM, 12 + 3.2 * input.windSpeedMS);

  // source: vertical ocean thermocline profile warm_at(z) from src/makers/alien-seas/core/planet-ocean/src/alien/world.rs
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

  // source: src/makers/alien-seas/core/planet-ocean/src/alien/plan.rs Sea::new oxygen, calcite lysocline, productivity & seed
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
