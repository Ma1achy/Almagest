import type { LifeStage } from '../biospheres/record';
// source: legacy reef-life/zone.ts; Williams et al. 2013 (20-74% coral cover); Laverick et al. 2020 (depth transitions); NOAA Coral Reef Watch (MMM + 1 C, 4-12 DHW bleaching); Storlazzi et al. 2003
import { standing, inFrame } from '../../../core/physics/frames/stand';
import { solarTemperatureK } from '../../../core/physics/constants';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { byName, childOf } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import type { Kelvin, Metres, MetresPerSecond, MetresPerSecond2, Seconds, UnitInterval } from '../../../core/units';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Common } from '../../../universe/common';
import { YEAR_S, seconds, type Moment } from '../../../universe/time/clock';
import type { ClimateSample } from '../../land/climate/sample';
import type { WaterBodyKind, WaterReading } from '../../land/waters/face';
import type { DepthZone, WildSeaZone } from '../../land/waters/depth';
import type { LiquidKind } from '../../land/waters/liquids';
import {
  Rand,
  TAU,
  type Vector3,
  cross,
  dot,
  hash4,
  len,
  mix,
  noise,
  sat,
  smooth,
  sub,
  unit,
} from '../flora/growth/kit';
import type { GrowthEnv, ColonyState } from './grow';
import {
  KELP_RECORD,
  SEAGRASS_RECORD,
  VENT_RECORD,
  type ReefOrganismRecord,
  organismCatalog,
} from './records';
import { BANDS, band, flat } from './stuff';
import { type SwellSpec, orbitalSpeedMS } from './surge';

const KELVIN_ZERO_C: Kelvin = 273.15;
const EARTH_GRAVITY_MS2: MetresPerSecond2 = 9.81;
const VISIBLE_THREE_BANDS: Bands = { channels: [[[0.465, 1]], [[0.550, 1]], [[0.610, 1]]], z: 0 };

export type SeaCommunityKind =
  | 'dry'
  | 'coral-reef'
  | 'kelp-forest'
  | 'seagrass-meadow'
  | 'hydrothermal-vent'
  | 'pelagic-drifters'
  | 'barren-seafloor';

export type BleachingPhase = 'healthy' | 'stressed' | 'bleached' | 'recovering' | 'dead';

export interface MissingFaceNote {
  readonly face: string;
  readonly reason: string;
}

export interface SeaHabitat {
  readonly seed: number;
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly submerged: boolean;
  readonly bodyKind: WaterBodyKind;
  readonly liquidKind: LiquidKind | null;
  readonly depthM: Metres;
  readonly bedHeightM: Metres;
  readonly floorRadiusM?: Metres;
  readonly bedNormal: Vector3;
  readonly steep: UnitInterval;
  readonly sandShare: UnitInterval;
  readonly rockId: string;
  readonly lightShare: UnitInterval;
  readonly bandIrradianceWm2: readonly number[];
  readonly kdPerM: number;
  readonly clearnessM: Metres;
  readonly bestWaterNm: number;
  readonly isNight: boolean;
  readonly starWarmthK: Kelvin;
  readonly gravityMS2: MetresPerSecond2;
  readonly swell: SwellSpec;
  readonly flow: UnitInterval;
  readonly currentEastMS: MetresPerSecond;
  readonly currentNorthMS: MetresPerSecond;
  readonly warmthK: Kelvin;
  readonly warmestMonthK: Kelvin;
  readonly coldestMonthK: Kelvin;
  readonly annualMeanK: Kelvin;
  readonly salinityGKg: number;
  readonly calciteSaturation: UnitInterval;
  readonly oxygenShare: number;
  readonly iceCoverShare: UnitInterval;
  readonly ventActive: boolean;
  readonly ventStrength: UnitInterval;
  readonly ventFluidWarmthK: Kelvin;
  readonly depthZone: DepthZone;
  readonly wildZone: WildSeaZone;
  readonly habitable: boolean;
  readonly habitabilityReason?: string;
  readonly imaginedLife: boolean;
  readonly lifeStage?: LifeStage;
  readonly shelterShare: UnitInterval;
  readonly waveEnergyFactor: UnitInterval;
  readonly stressOverrideDhw?: number;
  readonly missingFaces: readonly MissingFaceNote[];
}

export interface ThermalDynamics {
  readonly ageYears: number;
  readonly thermalStressDhw: number;
  readonly bleachShare: UnitInterval;
  readonly deadShare: UnitInterval;
  readonly brokenShare: UnitInterval;
  readonly recoveryShare: UnitInterval;
  readonly phase: BleachingPhase;
  readonly state: ColonyState;
}

export interface CoverSummary {
  readonly community: SeaCommunityKind;
  readonly coralCover: UnitInterval;
  readonly weedCover: UnitInterval;
  readonly kelpCover: UnitInterval;
  readonly seagrassCover: UnitInterval;
  readonly softCover: UnitInterval;
  readonly spongeCover: UnitInterval;
  readonly ventCover: UnitInterval;
  readonly pinkCrustCover: UnitInterval;
  readonly turfCover: UnitInterval;
  readonly sandCover: UnitInterval;
  readonly roughnessM: Metres;
  readonly dominantKinds: readonly string[];
}

export interface LocalSpot {
  readonly p: Vector3;
  readonly n: Vector3;
  readonly light: UnitInterval;
  readonly flow: UnitInterval;
  readonly steep: UnitInterval;
  readonly sand: UnitInterval;
  readonly shelterFactor: UnitInterval;
  readonly warmthC: number;
  readonly salinityGKg: number;
  readonly calciteSaturation: UnitInterval;
  readonly depthM: Metres;
}

export interface SeaFloorPatch {
  readonly seed: number;
  readonly habitat: SeaHabitat;
  readonly kdPerM: number;
  readonly swell: SwellSpec;
  readonly lengthM: Metres;
  at(alongM: Metres, acrossM: Metres, footprintM: Metres): {
    readonly p: Vector3;
    readonly sandM: Metres;
    readonly shelterFactor: UnitInterval;
    readonly crossShoreM: Metres;
  };
  normal(alongM: Metres, acrossM: Metres, footprintM: Metres): Vector3;
  spot(alongM: Metres, acrossM: Metres): LocalSpot;
  alongForX(crossShoreM: Metres): Metres;
  nearestAlong(positionM: Vector3): Metres;
}

export interface PlacedColony {
  readonly record: ReefOrganismRecord;
  readonly p: Vector3;
  readonly n: Vector3;
  readonly sizeM: Metres;
  readonly seed: number;
  readonly spinRad: number;
  readonly env: GrowthEnv;
  readonly alongM: Metres;
  readonly acrossM: Metres;
}

export interface PlacementWant {
  readonly eye: Vector3;
  readonly look: Vector3;
  readonly fovDeg: number;
  readonly widthPx: number;
  readonly knobPx?: number;
  readonly farM?: Metres;
  readonly coverScale?: number;
  readonly keep?: (positionM: Vector3, radiusM: Metres) => boolean;
  readonly timeS?: Seconds;
}

export interface HabitatExplanation {
  readonly address: PlaceKey;
  readonly community: SeaCommunityKind;
  readonly summary: string;
  readonly causes: readonly string[];
  readonly limits: readonly string[];
  readonly missing: readonly MissingFaceNote[];
}

export interface FaceHabitatInputs {
  readonly seed: number;
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly water: WaterReading;
  readonly climate?: ClimateSample;
  readonly bedNormal?: Vector3;
  readonly looseM?: Metres;
  readonly rockId?: string;
  readonly lifeStage?: LifeStage;
  readonly starWarmthK?: Kelvin;
  readonly gravityMS2?: MetresPerSecond2;
  readonly directLightShare?: UnitInterval;
  readonly isNight?: boolean;
  readonly imaginedLife: boolean;
  readonly stressOverrideDhw?: number;
  readonly missingFaces?: readonly MissingFaceNote[];
}

function faultSummary(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return `not in yet (${fault.face})`;
    case 'off': return `off (${fault.giver})`;
    case 'circle': return `circular face (${fault.path.join(' -> ')})`;
    case 'not-loaded': return `not loaded (${fault.why})`;
    case 'part-not-in-yet': return `part not in yet (${fault.what})`;
    case 'nothing-there': return `nothing there (${fault.what})`;
    case 'outside-law': return `${fault.law}: ${fault.says}`;
  }
}

function resampleOpticsTo16Bands(
  opticsIrradiance31: Float32Array | undefined,
  depthM: Metres,
  kdPerM: number,
  surfaceWm2: number,
  isNight: boolean,
): readonly number[] {
  if (isNight) return flat(0);
  if (opticsIrradiance31 && opticsIrradiance31.length >= 31) {
    return Array.from({ length: BANDS }, (_, i) => Math.max(0, opticsIrradiance31[2 * i]!));
  }
  const safeDepth = Math.max(0, depthM);
  // source: Pope & Fry 1997 pure water red absorption shape blended with kdPerM
  return band(nm => {
    const redExtra = 0.45 * smooth(560, 700, nm);
    const atten = Math.exp(-(kdPerM + redExtra) * safeDepth);
    return (surfaceWm2 / BANDS) * atten;
  });
}

export function habitatFromReadings(input: FaceHabitatInputs): SeaHabitat {
  const { water, climate } = input;
  const submerged = water.surfacePresent && (water.bodyKind === 'sea' || water.bodyKind === 'pool');
  const depthM = submerged ? Math.max(0.05, water.depthM) : 0;
  const bedNormal = input.bedNormal ? unit(input.bedNormal) : [0, 0, 1] as Vector3;
  const steep = 1 - sat(bedNormal[2]);
  const looseM = input.looseM ?? (water.depthM < 4 && water.wave.significantHeightM < 0.7 ? 0.35 : 0.04);
  const sandShare = smooth(0.01, 0.25, looseM) * (1 - 0.85 * steep);
  const kdPerM = Math.max(0.025, Math.min(2.5, water.column.optics.minAttenuationPerM || 0.065));
  const opticsShare = sat(water.column.optics.surfaceShare);
  const isNight = input.isNight ?? (water.column.optics.totalVisibleWm2 <= 1e-4 && (climate?.sunlightWm2 ?? 1) <= 1);
  const dayLightShare = opticsShare > 0
    ? opticsShare
    : Math.exp(-kdPerM * depthM) * (1 - 0.85 * water.iceCoverShare);
  const lightShare = isNight
    ? 0
    : sat((input.directLightShare ?? dayLightShare) * (0.30 + 0.70 * sat(bedNormal[2] * 1.05)));
  const bandIrradianceWm2 = resampleOpticsTo16Bands(
    water.column.optics.bandIrradianceWm2,
    depthM,
    kdPerM,
    Math.max(0, water.column.optics.totalVisibleWm2),
    isNight,
  );
  const gravityMS2 = input.gravityMS2 ?? EARTH_GRAVITY_MS2;
  const swell: SwellSpec = {
    heightM: Math.max(0, water.wave.significantHeightM),
    periodS: Math.max(2, water.wave.peakPeriodS || 8),
    headingRad: Math.atan2(water.wave.directionNorth, water.wave.directionEast),
    bedDepthM: Math.max(depthM + 0.4, 2),
    driftMS: [water.flowEastMS, water.flowNorthMS],
    gravityMS2,
  };
  const orbitalMS = submerged ? orbitalSpeedMS(swell, -depthM) : 0;
  const flow = submerged ? sat((orbitalMS + 0.6 * water.flowSpeedMS) / 1.5) : 0;
  const warmthK = water.column.warmthK || water.warmthK;
  const annualMeanK = climate?.annualMeanKelvin ?? warmthK;
  const warmestMonthK = climate?.warmestMonthKelvin ?? Math.max(warmthK, annualMeanK + 2);
  const coldestMonthK = climate?.coldestMonthKelvin ?? Math.min(warmthK, annualMeanK - 2);
  const shelterShare = sat(
    water.column.grownConditions?.shelter
    ?? (smooth(0.42, 0.12, flow) * smooth(18, 3, depthM)),
  );
  const waveEnergyFactor = sat(water.wave.breakingShare + 0.4 * sat(water.wave.significantHeightM / 3.5));

  return {
    seed: input.seed,
    address: input.address,
    moment: input.moment,
    submerged,
    bodyKind: water.bodyKind,
    liquidKind: water.liquid,
    depthM,
    bedHeightM: water.bedHeightM,
    bedNormal,
    steep,
    sandShare,
    rockId: input.rockId ?? 'limestone',
    lightShare,
    bandIrradianceWm2,
    kdPerM,
    clearnessM: water.clearnessM,
    bestWaterNm: water.column.optics.bestWavelengthNm || 490,
    isNight,
    starWarmthK: input.starWarmthK ?? solarTemperatureK,
    gravityMS2,
    swell,
    flow,
    currentEastMS: water.flowEastMS,
    currentNorthMS: water.flowNorthMS,
    warmthK,
    warmestMonthK,
    coldestMonthK,
    annualMeanK,
    salinityGKg: water.column.saltGKg,
    calciteSaturation: water.column.calciteSaturation,
    oxygenShare: water.column.oxygenShare,
    iceCoverShare: water.iceCoverShare,
    ventActive: water.column.vent.active,
    ventStrength: water.column.vent.strength,
    ventFluidWarmthK: water.column.vent.fluidWarmthK,
    depthZone: water.column.zone,
    wildZone: water.column.wildZone,
    habitable: water.column.habitability.habitable,
    ...!water.column.habitability.habitable && { habitabilityReason: water.column.habitability.reason },
    imaginedLife: input.imaginedLife,
    ...input.lifeStage !== undefined && { lifeStage: input.lifeStage },
    shelterShare,
    waveEnergyFactor,
    ...input.stressOverrideDhw !== undefined && { stressOverrideDhw: input.stressOverrideDhw },
    missingFaces: input.missingFaces ?? [],
  };
}

export async function readHabitatFromFaces(
  take: Take,
  asked: PlaceAsked,
  spot: Spot,
  universeSeed: number,
  how: Common,
): Promise<Answer<SeaHabitat>> {
  const missing: MissingFaceNote[] = [];
  const watersFace = await take('waters');
  if (!watersFace.ok) return failed(watersFace.error);
  const watersWorld = await watersFace.value.of(asked);
  if (!watersWorld.ok) return failed(watersWorld.error);
  const waterRes = watersWorld.value.at(spot);
  if (!waterRes.ok) return failed(waterRes.error);

  let climate: ClimateSample | undefined;
  let starWarmthK: Kelvin | undefined;
  const climateFace = await take('climate');
  if (!climateFace.ok) {
    missing.push({ face: 'climate', reason: faultSummary(climateFace.error) });
  } else {
    const climateWorld = await climateFace.value.of(asked);
    if (!climateWorld.ok) {
      missing.push({ face: 'climate', reason: faultSummary(climateWorld.error) });
    } else {
      const sample = climateWorld.value.at(spot);
      if (sample.ok) climate = sample.value;
      else missing.push({ face: 'climate', reason: faultSummary(sample.error) });
    }
  }

  let floorRadiusM: Metres | undefined;
  let bedNormal: Vector3 | undefined;
  let looseM: Metres | undefined;
  let rockId: string | undefined;
  const groundFace = await take('ground');
  if (!groundFace.ok) {
    missing.push({ face: 'ground', reason: faultSummary(groundFace.error) });
  } else {
    const groundWorld = await groundFace.value.of(asked);
    if (!groundWorld.ok) {
      missing.push({ face: 'ground', reason: faultSummary(groundWorld.error) });
    } else {
      const place = groundWorld.value.at(spot);
      if (place.ok) {
        const turn = standing(spot.direction);
        const normal = place.value.normal;
        bedNormal = [dot(normal, [...inFrame(turn, [1, 0, 0])]), dot(normal, [...inFrame(turn, [0, 1, 0])]), dot(normal, [...spot.direction])];
        floorRadiusM = groundWorld.value.radiusM + place.value.figureRiseM + place.value.reliefM;
        looseM = place.value.looseM;
        rockId = place.value.rockId;
      } else {
        missing.push({ face: 'ground', reason: faultSummary(place.error) });
      }
    }
  }

  let lifeStage: LifeStage | undefined;
  const lifeFace = await take('life');
  if (!lifeFace.ok) {
    missing.push({ face: 'life', reason: faultSummary(lifeFace.error) });
  } else {
    const lifeWorld = await lifeFace.value.of(asked);
    if (!lifeWorld.ok) {
      missing.push({ face: 'life', reason: faultSummary(lifeWorld.error) });
    } else {
      lifeStage = lifeWorld.value.evolution?.stage;
    }
  }

  let isNight: boolean | undefined;
  const lightFace = await take('light');
  if (!lightFace.ok) {
    missing.push({ face: 'light', reason: faultSummary(lightFace.error) });
  } else {
    const lightWorld = await lightFace.value.of(asked);
    if (!lightWorld.ok) {
      missing.push({ face: 'light', reason: faultSummary(lightWorld.error) });
    } else {
      const incident = lightWorld.value.incident(spot, VISIBLE_THREE_BANDS);
      if (incident.ok) {
        const directSum = incident.value.directNmgy[0] + incident.value.directNmgy[1] + incident.value.directNmgy[2];
        const skySum = incident.value.skyNmgy[0] + incident.value.skyNmgy[1] + incident.value.skyNmgy[2];
        isNight = directSum + skySum < 1e-4;
      } else {
        missing.push({ face: 'light', reason: faultSummary(incident.error) });
      }
    }
  }

  const substancesFace = await take('substances');
  if (!substancesFace.ok) {
    missing.push({ face: 'substances', reason: faultSummary(substancesFace.error) });
  } else {
    const substancesWorld = await substancesFace.value.of(asked);
    if (!substancesWorld.ok) {
      missing.push({ face: 'substances', reason: faultSummary(substancesWorld.error) });
    } else {
      const subSample = substancesWorld.value.at(spot);
      if (subSample.ok && !rockId) rockId = subSample.value.why;
      else if (!subSample.ok) missing.push({ face: 'substances', reason: faultSummary(subSample.error) });
    }
  }

  const localSeed = byName(universeSeed, 'land', asked.address || 'sea');
  return succeeded({ floorRadiusM, ...habitatFromReadings({
    seed: localSeed,
    address: asked.address,
    moment: asked.moment,
    water: waterRes.value,
    climate,
    bedNormal,
    looseM,
    rockId,
    lifeStage,
    starWarmthK,
    isNight,
    imaginedLife: how.imagined > 0,
    missingFaces: missing,
  }) });
}

// source: NOAA Coral Reef Watch bleaching threshold (MMM + 1 C, Alert 1 at 4 DHW, Alert 2 at 8 DHW) and recovery timescale (months to decade)
export function bleachingAndAgeState(
  habitat: SeaHabitat,
  colonySeed: number,
  record?: ReefOrganismRecord,
): ThermalDynamics {
  const resistance = record?.traits.bleachResistance ?? 0.1;
  const symbiotic = record?.traits.symbiotic ?? true;
  const years = seconds(habitat.moment) / YEAR_S;
  const rng = new Rand(childOf(colonySeed, 'individual', 7));
  const regionPhase = ((habitat.seed >>> 0) % 1009) / 1009;

  // source: deterministic multi-year marine heatwave oscillation (5-7 yr ENSO-like recurrence) combined with instantaneous thermal anomaly
  const cyclePeriodYr = 5.4 + 2.2 * regionPhase;
  const cyclePhase = (((years / cyclePeriodYr) + regionPhase) % 1 + 1) % 1;
  const currentC = habitat.warmthK - KELVIN_ZERO_C;
  const mmmC = habitat.warmestMonthK - KELVIN_ZERO_C;
  const excessNowC = Math.max(0, currentC - (mmmC + 0.5));
  const wavePeak = Math.exp(-(((cyclePhase - 0.5) / 0.085) ** 2));
  const warmSeaWindow = smooth(20, 26, mmmC);
  const regionalDhw = habitat.stressOverrideDhw !== undefined
    ? Math.max(0, habitat.stressOverrideDhw)
    : warmSeaWindow * (excessNowC * 6.5 + 14.5 * Math.max(0, wavePeak - 0.35));

  const individualNoise = 0.25 * (rng.u() - 0.5);
  const effectiveDhw = symbiotic ? Math.max(0, regionalDhw * (1 - 0.65 * resistance) + individualNoise * regionalDhw) : 0;
  const bleachShare = symbiotic ? sat(smooth(2.5, 9.5, effectiveDhw)) : 0;

  const yearsSincePeak = cyclePhase >= 0.5
    ? (cyclePhase - 0.5) * cyclePeriodYr
    : (cyclePhase + 0.5) * cyclePeriodYr;
  const recoveryShare = sat(smooth(0.15, 2.5, yearsSincePeak) * (1 - bleachShare));

  const severeMortality = symbiotic ? sat(smooth(7.5, 14.5, effectiveDhw)) * (1 - 0.5 * resistance) : 0;
  const residueScale = habitat.stressOverrideDhw !== undefined ? smooth(0.5, 4, habitat.stressOverrideDhw) : 1;
  const postEventResidue = residueScale * warmSeaWindow * 0.35 * Math.exp(-yearsSincePeak / 4.0) * (1 - 0.5 * resistance);
  const baseAgeDead = 0.06 + 0.14 * rng.u();
  const deadShare = sat(baseAgeDead + 0.65 * severeMortality + postEventResidue * (1 - recoveryShare));

  const stormPeriodYr = 3.1 + 3.5 * ((habitat.seed >>> 4) % 97) / 97;
  const stormCycle = (((years / stormPeriodYr) + rng.u() * 0.25) % 1 + 1) % 1;
  const ageYears = Math.max(0.4, (0.5 + 14 * rng.u()) * (0.25 + 0.75 * stormCycle) * (1 - 0.45 * severeMortality));

  const fragility = 1 - 0.7 * resistance;
  const brokenShare = habitat.waveEnergyFactor > 0.2 && rng.u() < 0.28 * habitat.waveEnergyFactor * fragility
    ? sat(0.25 + 0.55 * habitat.waveEnergyFactor * fragility)
    : 0;

  let phase: BleachingPhase = 'healthy';
  if (deadShare > 0.75) phase = 'dead';
  else if (bleachShare >= 0.5) phase = 'bleached';
  else if (bleachShare >= 0.15) phase = 'stressed';
  else if (postEventResidue > 0.08 && yearsSincePeak < 3.0) phase = 'recovering';

  return {
    ageYears,
    thermalStressDhw: regionalDhw,
    bleachShare,
    deadShare,
    brokenShare,
    recoveryShare,
    phase,
    state: {
      bleach: bleachShare,
      dead: deadShare,
      broken: brokenShare,
    },
  };
}

function thermalFitness(tempC: number, windowC: readonly [number, number, number, number]): UnitInterval {
  const [minC, optLoC, optHiC, maxC] = windowC;
  if (tempC <= minC || tempC >= maxC) return 0;
  return smooth(minC, optLoC, tempC) * smooth(maxC, optHiC, tempC);
}

// source: legacy reef-life/zone.ts niche scoring widened with thermal, salinity, and calcite windows
export function ecologicalLiking(
  record: ReefOrganismRecord,
  spot: {
    readonly light: UnitInterval;
    readonly flow: UnitInterval;
    readonly steep: UnitInterval;
    readonly warmthC?: number;
    readonly salinityGKg?: number;
    readonly calciteSaturation?: UnitInterval;
  },
): number {
  const n = record.niche;
  const lightTerm = Math.log(Math.max(spot.light, 1e-4) / n.light) / n.lightSpreadLn;
  const flowTerm = (spot.flow - n.flow) / n.flowSpread;
  const slopeTerm = Math.max(0, Math.abs(spot.steep - n.steep) - 0.15) / 0.38;
  let score = record.share * Math.exp(-0.5 * (lightTerm * lightTerm + flowTerm * flowTerm + slopeTerm * slopeTerm));

  if (spot.warmthC !== undefined) {
    score *= thermalFitness(spot.warmthC, n.thermalWindowC);
  }
  if (spot.salinityGKg !== undefined && !record.imagined) {
    score *= smooth(n.minSalinityGKg * 0.65, n.minSalinityGKg, spot.salinityGKg);
  }
  if (n.requiresCalcite && spot.calciteSaturation !== undefined && !record.imagined) {
    score *= smooth(0.15, 0.55, spot.calciteSaturation);
  }
  return score;
}

export function kelpFitnessAt(habitat: SeaHabitat): UnitInterval {
  if (!habitat.submerged || !habitat.habitable) return 0;
  const tempC = habitat.warmthK - KELVIN_ZERO_C;
  const thermal = thermalFitness(tempC, KELP_RECORD.thermalWindowC);
  const depth = smooth(0.8, KELP_RECORD.depthRangeM[0], habitat.depthM) * smooth(KELP_RECORD.depthRangeM[1] + 10, KELP_RECORD.depthRangeM[1], habitat.depthM);
  const light = smooth(0.015, 0.08, Math.max(habitat.lightShare, Math.exp(-habitat.kdPerM * habitat.depthM)));
  const rock = 1 - 0.85 * habitat.sandShare;
  const salt = smooth(15, 25, habitat.salinityGKg);
  return sat(thermal * depth * light * rock * salt);
}

export function seagrassFitnessAt(habitat: SeaHabitat): UnitInterval {
  if (!habitat.submerged || !habitat.habitable) return 0;
  const tempC = habitat.warmthK - KELVIN_ZERO_C;
  const thermal = thermalFitness(tempC, SEAGRASS_RECORD.thermalWindowC);
  const depth = smooth(0.3, SEAGRASS_RECORD.depthRangeM[0], habitat.depthM) * smooth(SEAGRASS_RECORD.depthRangeM[1] + 6, SEAGRASS_RECORD.depthRangeM[1], habitat.depthM);
  const light = smooth(0.04, 0.20, Math.max(habitat.lightShare, Math.exp(-habitat.kdPerM * habitat.depthM)));
  const sandy = smooth(0.20, 0.65, habitat.sandShare);
  const calm = smooth(0.85, 0.35, habitat.flow);
  return sat(thermal * depth * light * sandy * calm);
}

export function ventFitnessAt(habitat: SeaHabitat): UnitInterval {
  if (!habitat.submerged || !habitat.habitable) return 0;
  if (!habitat.ventActive || habitat.depthM < VENT_RECORD.minDepthM) return 0;
  return sat(smooth(VENT_RECORD.minVentStrength, 0.45, habitat.ventStrength));
}

export function coverAtLocalSpot(
  spot: LocalSpot,
  organisms: readonly ReefOrganismRecord[],
): {
  readonly coralCover: UnitInterval;
  readonly weedCover: UnitInterval;
  readonly softCover: UnitInterval;
  readonly spongeCover: UnitInterval;
  readonly ranked: readonly { readonly name: string; readonly score: number }[];
} {
  let coralSum = 0;
  let weedSum = 0;
  let softSum = 0;
  let spongeSum = 0;
  const ranked: { readonly name: string; readonly score: number }[] = [];
  for (const org of organisms) {
    const score = ecologicalLiking(org, spot);
    if (score > 1e-4) ranked.push({ name: org.name, score });
    if (org.traits.coverGroup === 'coral') coralSum += score;
    else if (org.traits.coverGroup === 'weed') weedSum += score;
    else if (org.guild === 'soft-coral') softSum += score;
    else if (org.guild === 'sponge') spongeSum += score;
  }
  ranked.sort((a, b) => b.score - a.score);

  const benthicSum = coralSum + weedSum;
  // source: legacy reef-life/zone.ts cover fitted to settlePatch (within 0.10)
  const room = 0.97
    * (1 - Math.exp(-6 * benthicSum))
    * (1 - 0.34 * spot.shelterFactor)
    * (1 - 0.60 * spot.sand)
    * smooth(0.3, 0.7, spot.depthM);
  const coralCover = sat(room * coralSum / (benthicSum + 1e-9));
  const weedCover = sat(room * weedSum / (benthicSum + 1e-9));
  const softCover = sat(0.25 * (1 - Math.exp(-2 * softSum)) * (1 - 0.7 * spot.sand));
  const spongeCover = sat(0.22 * (1 - Math.exp(-2 * spongeSum)) * (1 - 0.7 * spot.sand));
  return { coralCover, weedCover, softCover, spongeCover, ranked };
}

export function habitatOrganisms(habitat: SeaHabitat): readonly ReefOrganismRecord[] {
  return organismCatalog({
    imaginedLife: habitat.imaginedLife,
    starWarmthK: habitat.starWarmthK,
    bestWaterNm: habitat.bestWaterNm,
    gravityMS2: habitat.gravityMS2,
    seed: habitat.seed,
    meanSeaC: habitat.annualMeanK - KELVIN_ZERO_C,
  });
}

export function habitatSpot(habitat: SeaHabitat): LocalSpot {
  const daylightRef = habitat.isNight
    ? sat(Math.exp(-habitat.kdPerM * habitat.depthM) * (0.30 + 0.70 * sat(habitat.bedNormal[2] * 1.05)) * (1 - 0.85 * habitat.iceCoverShare))
    : habitat.lightShare;
  const warmthC = habitat.warmthK - KELVIN_ZERO_C;
  return {
    p: [0, 0, -habitat.depthM],
    n: habitat.bedNormal,
    light: daylightRef,
    flow: habitat.flow,
    steep: habitat.steep,
    sand: habitat.sandShare,
    shelterFactor: habitat.shelterShare,
    warmthC,
    salinityGKg: habitat.salinityGKg,
    calciteSaturation: habitat.calciteSaturation,
    depthM: habitat.depthM,
  };
}

export function coverAtSpot(
  habitat: SeaHabitat,
  organisms: readonly ReefOrganismRecord[] = habitatOrganisms(habitat),
): CoverSummary {
  if (!habitat.submerged) {
    return {
      community: 'dry',
      coralCover: 0,
      weedCover: 0,
      kelpCover: 0,
      seagrassCover: 0,
      softCover: 0,
      spongeCover: 0,
      ventCover: 0,
      pinkCrustCover: 0,
      turfCover: 0,
      sandCover: 0,
      roughnessM: 0,
      dominantKinds: [],
    };
  }
  const ventCover = ventFitnessAt(habitat);
  if (!habitat.habitable || (habitat.lifeStage && (habitat.lifeStage === 'lifeless' || habitat.lifeStage === 'slime'))) {
    return {
      community: ventCover > 0.2 && habitat.habitable ? 'hydrothermal-vent' : 'barren-seafloor',
      coralCover: 0,
      weedCover: 0,
      kelpCover: 0,
      seagrassCover: 0,
      softCover: 0,
      spongeCover: 0,
      ventCover: habitat.habitable ? ventCover : 0,
      pinkCrustCover: 0,
      turfCover: 0,
      sandCover: habitat.sandShare,
      roughnessM: 0.04,
      dominantKinds: [],
    };
  }

  const localSpot = habitatSpot(habitat);
  const daylightRef = localSpot.light;
  const { coralCover, weedCover, softCover, spongeCover, ranked } = coverAtLocalSpot(localSpot, organisms);
  const kelpCover = sat(0.85 * kelpFitnessAt(habitat));
  const seagrassCover = sat(0.88 * seagrassFitnessAt(habitat));
  const pinkCrustCover = sat((1 - coralCover - habitat.sandShare) * 0.36 * smooth(0.05, 0.35, daylightRef) * (1 - 0.5 * habitat.shelterShare));
  const turfCover = sat(Math.max(0, 1 - coralCover - weedCover - pinkCrustCover - habitat.sandShare) * smooth(0.02, 0.15, daylightRef));
  const sandCover = sat(habitat.sandShare * (1 - 0.6 * seagrassCover));

  let community: SeaCommunityKind = 'barren-seafloor';
  if (ventCover >= 0.15) community = 'hydrothermal-vent';
  else if (coralCover >= 0.12 && coralCover >= kelpCover * 0.7 && coralCover >= seagrassCover * 0.7) community = 'coral-reef';
  else if (kelpCover >= 0.18) community = 'kelp-forest';
  else if (seagrassCover >= 0.18) community = 'seagrass-meadow';
  else if (habitat.depthM >= 60) community = 'pelagic-drifters';
  else if (coralCover + weedCover + softCover + spongeCover >= 0.06) community = 'coral-reef';

  const dominantKinds: string[] = [];
  if (community === 'hydrothermal-vent') dominantKinds.push('sulphide-chimney', 'tube-worms', 'vent-mussels', 'vent-shrimp');
  else if (community === 'kelp-forest') dominantKinds.push(KELP_RECORD.name, ...ranked.slice(0, 3).map(r => r.name));
  else if (community === 'seagrass-meadow') dominantKinds.push(SEAGRASS_RECORD.name, ...ranked.slice(0, 3).map(r => r.name));
  else if (community === 'pelagic-drifters') dominantKinds.push('jelly', 'comb', 'chain', 'spark');
  else dominantKinds.push(...ranked.slice(0, 5).map(r => r.name));

  const roughnessM = 0.02 + 0.38 * coralCover + 0.55 * kelpCover + 0.15 * seagrassCover + 0.45 * ventCover;
  return {
    community,
    coralCover,
    weedCover,
    kelpCover,
    seagrassCover,
    softCover,
    spongeCover,
    ventCover,
    pinkCrustCover,
    turfCover,
    sandCover,
    roughnessM,
    dominantKinds,
  };
}

// source: legacy reef-life/zone.ts REEF profile kept strictly as reference generator for OLD-vs-NEW parity
export const OLD_REFERENCE_PROFILE: readonly [number, number][] = [
  [-420, -9], [-260, -7], [-170, -3.4], [-120, -2.2], [-60, -1.5], [-18, -0.95],
  [-4, -0.55], [3, -0.9], [14, -3.2], [34, -6.6], [58, -10.5], [72, -12.2],
  [80, -14.5], [84, -20], [87, -32], [92, -50], [120, -75], [300, -160],
];

export interface ProfilePatchOptions {
  readonly seed: number;
  readonly line: readonly [number, number][];
  readonly swell: SwellSpec;
  readonly kdPerM: number;
  readonly spursM: Metres;
  readonly rough: number;
  readonly wanderM: Metres;
  readonly sandyM?: Metres;
  readonly habitat: SeaHabitat;
}

export function profileSeaFloorPatch(options: ProfilePatchOptions): SeaFloorPatch {
  const { seed, line, swell, kdPerM, spursM, rough, wanderM, habitat } = options;
  const arc: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    arc.push(arc[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  }
  const totalLen = arc[arc.length - 1]!;

  const sampleMean = (s: number): [number, number, number, number] => {
    const evalAt = (q: number): readonly [number, number] => {
      let j = 0;
      while (j < line.length - 2 && q > arc[j + 1]!) j++;
      const span = Math.max(1e-6, arc[j + 1]! - arc[j]!);
      const t = (q - arc[j]!) / span;
      return [mix(line[j]![0], line[j + 1]![0], t), mix(line[j]![1], line[j + 1]![1], t)];
    };
    const w = 2.2;
    const a = evalAt(s - w);
    const b = evalAt(s);
    const c = evalAt(s + w);
    const x = (a[0] + 2 * b[0] + c[0]) / 4;
    const z = (a[1] + 2 * b[1] + c[1]) / 4;
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    return [x, z, dx / l, dz / l];
  };

  const at = (alongM: Metres, acrossM: Metres, footprintM: Metres) => {
    const w = wanderM * (0.55 * noise(acrossM / 70, 0, 0, seed) + 0.25 * noise(acrossM / 21, 3, 0, seed));
    const [x, z, dx, dz] = sampleMean(alongM + w);
    const n2: readonly [number, number] = [-dz, dx];
    const detail = (scaleM: number): number => smooth(1.2, 3, scaleM / footprintM);
    const spurZone = smooth(4, 14, x) * smooth(74, 52, x);
    const gully = Math.pow(0.5 + 0.5 * Math.cos(TAU * (acrossM + 3.2 * noise(acrossM / 40, x / 34, 1, seed) + 1.6 * noise(x / 9, acrossM / 25, 2, seed)) / spursM), 5);
    const lagoon = smooth(-6, -26, x);
    const heads = lagoon * Math.max(0, noise(x / 11, acrossM / 11, 3, seed) + 0.45 * noise(x / 4.2, acrossM / 4.2, 4, seed) - 0.35) * 1.05;
    const wall = smooth(74, 84, x);
    let h = 0.85 * rough * noise(x / 6.5, acrossM / 6.5, z / 6.5, seed + 1) * (1 - 0.5 * lagoon) + heads - 1.45 * gully * spurZone;
    const bill = (l: number, amp: number, k: number): number =>
      detail(l) > 0 ? amp * detail(l) * (0.55 - Math.abs(noise(x / l, acrossM / l, z / l, k))) : 0;
    h += rough * (1 - 0.35 * lagoon) * (
      bill(2.3, 0.44 + 0.22 * wall, 11) + bill(0.9, 0.24 - 0.04 * wall, 12) + bill(0.36, 0.105, 13)
      + bill(0.14, 0.040, 14) + bill(0.055, 0.015, 15) + bill(0.021, 0.0052, 16) + bill(0.008, 0.0016, 17)
    );
    const sandLevel = (options.sandyM ?? -0.36) + 0.14 * noise(x / 13, acrossM / 13, 9, seed)
      - 1.02 * gully * spurZone
      + (0.34 + 0.35 * smooth(-60, -130, x)) * lagoon
      - 1.6 * wall
      - 0.9 * smooth(8, 0, Math.abs(x));
    const ripple = detail(0.16) * 0.012 * Math.sin(TAU * (x + 0.16 * noise(x / 1.1, acrossM / 1.1, 3, seed) + 0.5 * noise(x / 4, acrossM / 5, 7, seed)) / 0.17)
      * (0.5 + 0.5 * noise(x / 3, acrossM / 3, 5, seed));
    const sandM = sandLevel + 0.035 * noise(x / 1.3, acrossM / 1.3, 6, seed) - h;
    const totalH = sandM > 0 ? h + sandM + ripple * smooth(0, 0.05, sandM) : h;
    const topZ = z + n2[1] * totalH;
    const zClamped = topZ > -0.55 ? -0.55 + 0.33 * Math.tanh((topZ + 0.55) / 0.33) : topZ;
    return {
      p: [x + n2[0] * totalH, acrossM, zClamped] as Vector3,
      sandM,
      shelterFactor: x < -10 ? 1 : 0,
      crossShoreM: x,
    };
  };

  const normal = (alongM: Metres, acrossM: Metres, footprintM: Metres): Vector3 => {
    const eps = Math.max(footprintM, 0.02);
    const a = at(alongM + eps, acrossM, footprintM).p;
    const b = at(alongM - eps, acrossM, footprintM).p;
    const c = at(alongM, acrossM + eps, footprintM).p;
    const d = at(alongM, acrossM - eps, footprintM).p;
    return unit(cross(sub(a, b), sub(c, d)));
  };

  const spot = (alongM: Metres, acrossM: Metres): LocalSpot => {
    const q = at(alongM, acrossM, 0.25);
    const n = normal(alongM, acrossM, 0.3);
    const d = Math.max(0.1, -q.p[2]);
    const steep = 1 - sat(n[2]);
    const waveSpeed = orbitalSpeedMS({ ...swell, bedDepthM: Math.max(d + 0.4, 2) }, -d);
    const waveAtten = q.crossShoreM > -10 ? 1 : 0.30 + 0.70 * Math.exp((q.crossShoreM + 10) / 16);
    const flow = sat(waveSpeed / 1.5 * waveAtten + 0.12 * smooth(60, 85, q.crossShoreM));
    return {
      p: q.p,
      n,
      light: Math.exp(-kdPerM * d) * (0.30 + 0.70 * sat(n[2] * 1.05)),
      flow,
      steep,
      sand: smooth(-0.02, 0.05, q.sandM),
      shelterFactor: q.shelterFactor,
      warmthC: habitat.warmthK - KELVIN_ZERO_C,
      salinityGKg: habitat.salinityGKg,
      calciteSaturation: habitat.calciteSaturation,
      depthM: d,
    };
  };

  const alongForX = (crossShoreM: Metres): Metres => {
    let i = 0;
    while (i < line.length - 2 && crossShoreM > line[i + 1]![0]) i++;
    const spanX = Math.max(1e-6, line[i + 1]![0] - line[i]![0]);
    return arc[i]! + ((crossShoreM - line[i]![0]) / spanX) * (arc[i + 1]! - arc[i]!);
  };

  const nearestAlong = (positionM: Vector3): Metres => {
    let bestS = 0;
    let bestDist = 1e9;
    const w = wanderM * (0.55 * noise(positionM[1] / 70, 0, 0, seed) + 0.25 * noise(positionM[1] / 21, 3, 0, seed));
    const coarseStep = totalLen > 40 ? 8 : 2;
    for (let s = 0; s <= totalLen; s += coarseStep) {
      const [x, z] = sampleMean(s + w);
      const d = Math.hypot(x - positionM[0], z - positionM[2]);
      if (d < bestDist) {
        bestDist = d;
        bestS = s;
      }
    }
    const lo = Math.max(0, bestS - coarseStep);
    const hi = Math.min(totalLen, bestS + coarseStep);
    for (let s = lo; s <= hi; s += 0.5) {
      const [x, z] = sampleMean(s + w);
      const d = Math.hypot(x - positionM[0], z - positionM[2]);
      if (d < bestDist) {
        bestDist = d;
        bestS = s;
      }
    }
    return bestS;
  };

  return { seed, habitat, kdPerM, swell, lengthM: totalLen, at, normal, spot, alongForX, nearestAlong };
}

export function patchFromHabitat(habitat: SeaHabitat): SeaFloorPatch {
  const depth = Math.max(0.6, habitat.depthM);
  const slopeAngle = Math.asin(Math.min(0.95, Math.sqrt(Math.max(0, 1 - habitat.bedNormal[2] * habitat.bedNormal[2]))));
  const risePerM = Math.tan(Math.min(1.2, slopeAngle));
  const line: [number, number][] = [
    [-60, -Math.max(0.5, depth - 60 * risePerM * 0.35)],
    [-20, -Math.max(0.5, depth - 20 * risePerM * 0.7)],
    [0, -depth],
    [20, -(depth + 20 * risePerM * 0.9)],
    [60, -(depth + 60 * risePerM * 1.1)],
  ];
  const sandyM = mix(-0.9, 0.75, habitat.sandShare);
  return profileSeaFloorPatch({
    seed: habitat.seed,
    line,
    swell: habitat.swell,
    kdPerM: habitat.kdPerM,
    spursM: habitat.depthM < 25 && habitat.flow > 0.35 ? 15 : 1e6,
    rough: habitat.sandShare > 0.65 ? 0.2 : 0.95,
    wanderM: habitat.depthM < 25 ? 8 : 0,
    sandyM,
    habitat,
  });
}

const SIZE_CLASSES_M: readonly Metres[] = [2.4, 1.5, 0.95, 0.6, 0.38, 0.24, 0.15, 0.10];
const CLASS_DENSITY: readonly UnitInterval[] = [0.30, 0.45, 0.62, 0.80, 0.92, 0.97, 0.97, 0.92];

const inViewCone = (want: PlacementWant, posM: Vector3, radiusM: Metres): boolean => {
  const delta = sub(posM, want.eye);
  const distM = len(delta);
  if (distM < radiusM * 2.2 + 1.2) return true;
  const forward = unit(sub(want.look, want.eye));
  const angleRad = Math.acos(Math.max(-1, Math.min(1, dot(delta, forward) / distM)));
  return angleRad < want.fovDeg * Math.PI / 360 * 1.22 + radiusM / distM + 0.05;
};

// source: legacy reef-life/zone.ts ground-anchored multi-scale competition lattice
export function settlePatch(
  patch: SeaFloorPatch,
  want: PlacementWant,
  organisms: readonly ReefOrganismRecord[],
): PlacedColony[] {
  if (!patch.habitat.submerged || !patch.habitat.habitable || !organisms.length) return [];
  const out: PlacedColony[] = [];
  const pixRad = 2 * Math.tan(want.fovDeg * Math.PI / 360) / want.widthPx;
  const knobPx = want.knobPx ?? 5;
  const grid = new Map<string, PlacedColony[]>();
  const bucketKey = (a: number, b: number): string => `${a},${b}`;
  const centerAlong = patch.nearestAlong(want.eye);
  const maxFarM = want.farM ?? 60;
  const coverScale = want.coverScale ?? 1;

  for (let ci = 0; ci < SIZE_CLASSES_M.length; ci++) {
    const bigM = SIZE_CLASSES_M[ci]!;
    const cellM = bigM * 0.78;
    const reachM = Math.min(maxFarM, bigM / (knobPx * pixRad));
    const spanCells = Math.ceil(reachM / cellM);
    const i0 = Math.floor(centerAlong / cellM);
    const j0 = Math.floor(want.eye[1] / cellM);

    for (let i = i0 - spanCells; i <= i0 + spanCells; i++) {
      for (let j = j0 - spanCells; j <= j0 + spanCells; j++) {
        const h = hash4(i, j, ci, patch.seed);
        const rng = new Rand(h);
        const alongM = (i + rng.u()) * cellM;
        const acrossM = (j + rng.u()) * cellM;
        const u0 = rng.u();
        const u1 = rng.u();
        if (Math.hypot(alongM - centerAlong, acrossM - want.eye[1]) > reachM) continue;
        const baseChance = CLASS_DENSITY[ci]! * coverScale * (0.72 + 0.42 * noise(alongM / 5, acrossM / 5, 0, 77));
        if (u0 > baseChance) continue;
        const roughAt = patch.at(alongM, acrossM, 0.8);
        if (!inViewCone(want, roughAt.p, bigM + 0.1)) continue;
        const sp = patch.spot(alongM, acrossM);
        if (sp.p[2] > -0.35) continue;
        const chance = baseChance * (1 - 0.38 * sp.shelterFactor);
        if (u0 > chance) continue;

        const weights = organisms.map(org => {
          const upperScale = org.guild === 'stony-coral' ? 3.2 : 1.6;
          if (org.sizeM[1] < bigM * 0.62 || org.sizeM[0] > bigM * upperScale) return 0;
          const kindHash = org.name.length * 31 + org.name.charCodeAt(0) + 7 * org.name.charCodeAt(org.name.length - 1);
          const baseLike = ecologicalLiking(org, sp);
          if (baseLike < 0.004) return 0;
          const patched = baseLike * Math.exp(
            1.9 * noise(alongM / 5.5, acrossM / 5.5, kindHash, 21)
            + 1.0 * noise(alongM / 1.9, acrossM / 1.9, kindHash, 22),
          );
          return patched * (sp.sand > 0.5 ? org.traits.sandAffinity : 1);
        });
        const totalWeight = weights.reduce((a, b) => a + b, 0);
        if (totalWeight < 0.02 || (sp.sand > 0.5 && rng.u() > totalWeight * 1.5)) continue;

        let pick = rng.u() * totalWeight;
        let ki = 0;
        while (ki < weights.length - 1 && (pick -= weights[ki]!) > 0) ki++;
        const chosen = organisms[ki]!;
        const sizeM = Math.min(chosen.sizeM[1], Math.max(chosen.sizeM[0] * 0.25, bigM * (0.72 + 0.5 * u1)));
        const radiusM = sizeM * chosen.traits.footprintFactor;
        if (want.keep && !want.keep(sp.p, radiusM)) continue;

        let fits = true;
        const binM = 1.3;
        const minA = Math.floor((alongM - radiusM) / binM) - 1;
        const maxA = Math.floor((alongM + radiusM) / binM) + 1;
        const minB = Math.floor((acrossM - radiusM) / binM) - 1;
        const maxB = Math.floor((acrossM + radiusM) / binM) + 1;
        for (let a = minA; a <= maxA && fits; a++) {
          for (let b = minB; b <= maxB && fits; b++) {
            for (const existing of grid.get(bucketKey(a, b)) ?? []) {
              const distM = Math.hypot(existing.alongM - alongM, existing.acrossM - acrossM);
              const existingTraits = existing.record.traits;
              const existingFactor = existingTraits.underCanopyMaxM !== undefined && sizeM < existingTraits.underCanopyMaxM
                ? (existingTraits.underCanopyFootprintFactor ?? existingTraits.neighbourFootprintFactor)
                : existingTraits.neighbourFootprintFactor;
              const existingRad = existing.sizeM * existingFactor;
              if (distM < (existingRad + radiusM) * 0.74) {
                fits = false;
                break;
              }
            }
          }
        }
        if (!fits) continue;

        const placed: PlacedColony = {
          record: chosen,
          p: sp.p,
          n: sp.n,
          sizeM,
          seed: h,
          spinRad: rng.u() * TAU,
          env: { light: sp.light, flow: sp.flow },
          alongM,
          acrossM,
        };
        out.push(placed);
        for (let a = Math.floor((alongM - radiusM) / binM); a <= Math.floor((alongM + radiusM) / binM); a++) {
          for (let b = Math.floor((acrossM - radiusM) / binM); b <= Math.floor((acrossM + radiusM) / binM); b++) {
            const key = bucketKey(a, b);
            const list = grid.get(key);
            if (list) list.push(placed);
            else grid.set(key, [placed]);
          }
        }
      }
    }
  }
  return out;
}

export function levelOfColony(placed: PlacedColony, want: PlacementWant): number {
  const pixRad = 2 * Math.tan(want.fovDeg * Math.PI / 360) / want.widthPx;
  const distM = Math.max(0.05, len(sub(placed.p, want.eye)) - placed.sizeM * 0.5);
  const rec = placed.record;
  const featureM = rec.guild === 'stony-coral' ? (rec.cup?.gapM ?? rec.valley?.widthM ?? 0.008) : 0.008;
  const featurePx = Math.max(featureM, 0.003) / (distM * pixRad);
  const sizePx = placed.sizeM / (distM * pixRad);
  const knob = (want.knobPx ?? 5) / 5;
  let fine = featurePx > 6 * knob && sizePx > 160
    ? 0
    : featurePx > 2.6 * knob && sizePx > 90
      ? 1
      : sizePx > 130 * knob
        ? 2
        : sizePx > 40 * knob
          ? 3
          : sizePx > 17 * knob
            ? 4
            : 5;
  if (rec.guild !== 'stony-coral') {
    fine = sizePx > 330 ? 0 : sizePx > 160 ? 1 : sizePx > 90 ? 2 : sizePx > 36 ? 3 : sizePx > 16 ? 4 : 5;
  } else if (rec.form === 'crowns' && sizePx > 14) {
    fine = Math.min(fine, 1);
  }
  return fine;
}

export function classifySubstrate(
  seed: number,
  kdPerM: number,
  posM: Vector3,
  normal: Vector3,
  sandM: Metres,
  shelterFactor: UnitInterval,
  bleachShare: UnitInterval,
): [materialIndex: number, pigment: Vector3] {
  const a = noise(posM[0] / 0.9, posM[1] / 0.9, posM[2] / 0.9, seed + 31)
    + 0.55 * noise(posM[0] / 0.19, posM[1] / 0.19, posM[2] / 0.19, seed + 32)
    + 0.3 * noise(posM[0] / 0.05, posM[1] / 0.05, posM[2] / 0.05, seed + 33);
  const depthM = Math.max(0, -posM[2]);
  const light = Math.exp(-kdPerM * depthM) * (0.25 + 0.75 * sat(normal[2]));
  const e = noise(posM[0] / 0.31, posM[1] / 0.31, posM[2] / 0.31, seed + 34);
  if (depthM > 1000) {
    return a + 0.6 * e > 1.35 ? [8, [0.15 + 0.4 * sat(e), 0, 0]] : [7, [0.2 + 0.2 * a, 0, 0]];
  }
  if (sandM > 0.004 + 0.012 * a) {
    return [0, [0.04 + 0.05 * Math.max(0, a) + 0.25 * smooth(0.10, 0, sandM), 0.22 + 0.10 * e, 0]];
  }
  const retained = 1 - 0.93 * bleachShare;
  if (e > 1.05 && light > 0.08) {
    return [a > 0.3 ? 3 : a > -0.5 ? 6 : 4, [(0.95 + 0.15 * a) * retained, 0.20 * (0.3 + 0.7 * retained), 0.5]];
  }
  if (light < 0.16 && e + 0.5 * a < -0.55) {
    return [5, [0.75 + 0.2 * a, 0.08, 0]];
  }
  if (a + 0.55 * smooth(12, -2, shelterFactor > 0.5 ? 12 : depthM) - 0.35 * shelterFactor > 0.52) {
    return [2, [0.85 + 0.30 * e, 0.10 + 0.25 * Math.max(0, -e), 0]];
  }
  return [1, [Math.max(0.35, 0.75 + 0.30 * a) * (1 + 0.5 * bleachShare), Math.max(0.1, 0.5 + 0.35 * e) * (1 + bleachShare), 0]];
}

export function explainHabitat(
  habitat: SeaHabitat,
  cover: CoverSummary,
  dynamics: ThermalDynamics,
): HabitatExplanation {
  const causes: string[] = [];
  const limits: string[] = [];
  const tempC = habitat.warmthK - KELVIN_ZERO_C;

  if (!habitat.submerged) {
    return {
      address: habitat.address,
      community: 'dry',
      summary: `Dry ground (${habitat.bodyKind}) at ${habitat.bedHeightM.toFixed(1)} m; no marine reef community.`,
      causes: [`No standing seawater present (bodyKind=${habitat.bodyKind}).`],
      limits: ['Requires submerged marine water column.'],
      missing: habitat.missingFaces,
    };
  }

  causes.push(
    `Depth ${habitat.depthM.toFixed(1)} m (${habitat.depthZone}), warmth ${tempC.toFixed(1)} C, salinity ${habitat.salinityGKg.toFixed(1)} g/kg, clarity ${habitat.clearnessM.toFixed(1)} m.`,
  );
  causes.push(
    `Underwater light ${(habitat.lightShare * 100).toFixed(1)}% of surface (${habitat.isNight ? 'night' : 'day'}), wave orbital flow ${(habitat.flow * 100).toFixed(0)}%, slope ${(habitat.steep * 100).toFixed(0)}%, sand ${(habitat.sandShare * 100).toFixed(0)}%.`,
  );
  if (habitat.ventActive) {
    causes.push(`Active hydrothermal vent seam (strength ${habitat.ventStrength.toFixed(2)}, fluid ${habitat.ventFluidWarmthK.toFixed(0)} K).`);
  }
  if (cover.coralCover > 0.05) {
    causes.push(
      `Thermal stress ${dynamics.thermalStressDhw.toFixed(1)} DHW -> ${dynamics.phase} (bleach ${(dynamics.bleachShare * 100).toFixed(0)}%, age ${dynamics.ageYears.toFixed(1)} yr, recovery ${(dynamics.recoveryShare * 100).toFixed(0)}%).`,
    );
  }
  if (habitat.imaginedLife) {
    causes.push(`Imagined relatives active (star ${habitat.starWarmthK.toFixed(0)} K, gravity ${habitat.gravityMS2.toFixed(2)} m/s2).`);
  }

  if (!habitat.habitable) limits.push(`Uninhabitable sea (${habitat.habitabilityReason ?? 'physical limit'}).`);
  if (tempC < 17) limits.push('Too cold for tropical stony reef builders; favours kelp and cold-water weeds.');
  if (tempC > 24 && cover.kelpCover < 0.05) limits.push('Too warm for temperate giant kelp.');
  if (habitat.sandShare > 0.5 && cover.coralCover < 0.15) limits.push('Loose sand limits coral settlement and favours seagrass or burrowers.');
  if (habitat.calciteSaturation < 0.35 && !habitat.imaginedLife) limits.push('Low calcite saturation limits reef-building skeletons.');
  if (dynamics.bleachShare >= 0.4) limits.push(`Heat stress (${dynamics.thermalStressDhw.toFixed(1)} DHW) has bleached symbiont algae.`);

  const summary = `${cover.community}: coral ${(cover.coralCover * 100).toFixed(0)}%, kelp ${(cover.kelpCover * 100).toFixed(0)}%, seagrass ${(cover.seagrassCover * 100).toFixed(0)}%, vent ${(cover.ventCover * 100).toFixed(0)}% (${dynamics.phase}).`;
  return {
    address: habitat.address,
    community: cover.community,
    summary,
    causes,
    limits,
    missing: habitat.missingFaces,
  };
}
