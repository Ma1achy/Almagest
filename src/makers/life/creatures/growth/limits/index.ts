import { failed, succeeded, type Result } from '../../../../../core/result';
import { checkStructuralLimits, checkLightAndVisionLimits } from './body';
import { checkMediumLimits, type MutablePlanState } from './medium';
import type { BodyBuildFault, BodyKind, CoatWord, LawNote, SpeciesRecord, Vec3, WorldLimitsInput } from '../types';

export * from '../mass';

export const EARTH_LIMITS_WORLD: WorldLimitsInput = {
  // source: standard Earth sea-level gravity 9.80665 m/s^2, air density 1.225 kg/m^3, pressure 101325 Pa, O2 0.2095, Sun 5772 K at ~1000 W/m^2 surface peak
  gravityMS2: 9.81,
  airDensityKgM3: 1.225,
  pressurePa: 101325,
  oxygenShare: 0.2095,
  waterShare: 0.6,
  co2Pa: 42,
  temperatureK: 288,
  starTempK: 5772,
  lightFluxWM2: 680,
  foodYieldKgKm2Yr: 450000,
  windSpeedMS: 4.5,
  depthM: 0,
  medium: 'air',
  imaginedLife: true,
};

export interface RawBodyPlanMetrics {
  readonly speciesId: string;
  readonly kind: BodyKind;
  readonly flies: boolean;
  readonly onlyFlies: boolean;
  readonly gas: boolean;
  readonly needsOxygen: boolean;
  readonly still: boolean;
  readonly swims: boolean;
  readonly trophic: SpeciesRecord['trophic'];
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly legCount: number;
  readonly limbRadiusM: number;
  readonly limbLengthM: number;
  readonly wingSpanM: number;
  readonly wingAreaM2: number;
  readonly floatRadiusM: number;
  readonly eyeRadiusM: number;
  readonly headRadiusM: number;
  readonly gillShare: number;
  readonly coatWord: CoatWord;
  readonly strictLimits: boolean;
}

export interface CheckedPlanMetrics {
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly limbRadiusM: number;
  readonly wingSpanM: number;
  readonly wingAreaM2: number;
  readonly floatRadiusM: number;
  readonly eyeRadiusM: number;
  readonly blind: boolean;
  readonly peakWavelengthNm: number;
  readonly gillShare: number;
  readonly leafPigmentRgb: Vec3;
  readonly boneSafetyFactor: number;
  readonly notes: readonly LawNote[];
}

export function resolveWorldLimits(partial?: Partial<WorldLimitsInput>): WorldLimitsInput {
  if (!partial) return EARTH_LIMITS_WORLD;
  return {
    gravityMS2: partial.gravityMS2 ?? EARTH_LIMITS_WORLD.gravityMS2,
    airDensityKgM3: partial.airDensityKgM3 ?? EARTH_LIMITS_WORLD.airDensityKgM3,
    heatRatio: partial.heatRatio,
    pressurePa: partial.pressurePa ?? EARTH_LIMITS_WORLD.pressurePa,
    oxygenShare: partial.oxygenShare ?? EARTH_LIMITS_WORLD.oxygenShare,
    waterShare: partial.waterShare ?? EARTH_LIMITS_WORLD.waterShare,
    co2Pa: partial.co2Pa ?? EARTH_LIMITS_WORLD.co2Pa,
    temperatureK: partial.temperatureK ?? EARTH_LIMITS_WORLD.temperatureK,
    starTempK: partial.starTempK ?? EARTH_LIMITS_WORLD.starTempK,
    lightFluxWM2: partial.lightFluxWM2 ?? EARTH_LIMITS_WORLD.lightFluxWM2,
    foodYieldKgKm2Yr: partial.foodYieldKgKm2Yr ?? EARTH_LIMITS_WORLD.foodYieldKgKm2Yr,
    windSpeedMS: partial.windSpeedMS ?? EARTH_LIMITS_WORLD.windSpeedMS,
    ...(partial.risingMS !== undefined && { risingMS: partial.risingMS }),
    depthM: partial.depthM ?? EARTH_LIMITS_WORLD.depthM,
    medium: partial.medium ?? EARTH_LIMITS_WORLD.medium,
    imaginedLife: partial.imaginedLife ?? EARTH_LIMITS_WORLD.imaginedLife,
  };
}

export function starPeakWavelengthNm(starTempK: number): number {
  // source: Wien displacement law lambda_max = 2.897771955e6 nm*K / T
  const clampedTempK = Math.max(1200, Math.min(30000, starTempK));
  return 2.897771955e6 / clampedTempK;
}

export function leafPigmentForStar(starTempK: number, trophic: SpeciesRecord['trophic']): Vec3 {
  if (trophic === 'windtroph') {
    // source: non-photosynthetic wind-fed melanin/iron-oxide structural pigments, zero chlorophyll green peak
    return [0.24, 0.16, 0.13];
  }
  // source: Kiang et al. 2007, Astrobiology 7(1):222-251 — M-dwarf plants absorb broadly (dark red/black), F-star plants reflect blue/UV screen (amber/pale)
  if (starTempK < 3900) return [0.11, 0.06, 0.09];
  if (starTempK < 4700) return [0.28, 0.11, 0.12];
  if (starTempK > 6800) return [0.46, 0.39, 0.18];
  return [0.17, 0.34, 0.12];
}

export function checkWorldLimits(raw: RawBodyPlanMetrics, world: WorldLimitsInput): Result<CheckedPlanMetrics, BodyBuildFault> {
  const notes: LawNote[] = [];
  if (!(world.gravityMS2 > 0) || !Number.isFinite(world.gravityMS2)) {
    return failed({ kind: 'invalid-species', speciesId: raw.speciesId, reason: 'world gravity must be finite and positive' });
  }
  if (!(raw.massKg > 0) || !(raw.heightM > 0)) {
    return failed({ kind: 'invalid-species', speciesId: raw.speciesId, reason: 'species mass and height must be positive' });
  }

  if (raw.kind === 'lith') {
    const o2Pa = world.oxygenShare * world.pressurePa;
    // source: rock-world/world.ts unfit(): silicone polymers oxidize above 1e4 Pa O2 and hydrolyse in wet air > 1 kg/m^2
    if (o2Pa > 1e4) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'oxygen partial pressure above 10 kPa burns silicone chains to silica' });
    }
    if ((world.waterShare ?? 0) > 1) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'liquid water column breaks hot silicone chains' });
    }
    if (world.temperatureK < 423 || world.temperatureK > 573) {
      return failed({ kind: 'chemistry-unfit', speciesId: raw.speciesId, reason: 'temperature outside 423..573 K silicone reaction window' });
    }
  }

  if (raw.kind === 'plant' && raw.trophic === 'autotroph' && world.lightFluxWM2 < 0.05) {
    return failed({
      kind: 'starlight-absent-for-plant',
      speciesId: raw.speciesId,
      lightFluxWM2: world.lightFluxWM2,
      reason: 'photosynthetic plant cannot grow below 0.05 W/m^2 starlight compensation point',
    });
  }

  const state: MutablePlanState = {
    massKg: raw.massKg,
    heightM: raw.heightM,
    lengthM: raw.lengthM,
    limbRadiusM: raw.limbRadiusM,
    wingSpanM: raw.wingSpanM,
    wingAreaM2: raw.wingAreaM2,
    floatRadiusM: raw.floatRadiusM,
    eyeRadiusM: raw.eyeRadiusM,
    gillShare: raw.gillShare,
  };

  const mediumRes = checkMediumLimits(raw, world, state, notes);
  if (!mediumRes.ok) return mediumRes;

  const boneRes = checkStructuralLimits(raw, world, state, notes);
  if (!boneRes.ok) return boneRes;

  const peakWavelengthNm = starPeakWavelengthNm(world.starTempK);
  const leafPigmentRgb = leafPigmentForStar(world.starTempK, raw.trophic);
  const blind = checkLightAndVisionLimits(raw, world, state, peakWavelengthNm, notes);

  return succeeded({
    ...state,
    blind,
    peakWavelengthNm,
    leafPigmentRgb,
    boneSafetyFactor: boneRes.value,
    notes,
  });
}
