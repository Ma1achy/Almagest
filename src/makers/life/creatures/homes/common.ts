import { pow } from '../../../../core/math/det';
import type { Sea as WildSeaInput } from '../../alien/genomes/sea';
import type { OtherId } from '../../alien/species/others';
import type { Rec as RockWorldRec } from '../../alien/rock-world/globe';
import type { Air as AloftAir } from '../../fauna/aloft/air';
import type {
  HomeKind,
  Quantity,
  SpeciesBody,
  SpeciesNeeds,
  SpeciesRecord,
  Tolerance,
} from '../growth/types';

export function qty(value: number, unit: string, minScale = 0.65, maxScale = 1.45): Quantity {
  return { value, unit, range: [value * minScale, value * maxScale] };
}

export function tol(min: number, optLo: number, optHi: number, max: number, unit: string): Tolerance {
  return { min, optLo, optHi, max, unit };
}

export function makeNeeds(overrides: Partial<SpeciesNeeds>): SpeciesNeeds {
  return {
    warmthC: overrides.warmthC ?? tol(-10, 8, 28, 44, 'C'),
    coldestMonthC: overrides.coldestMonthC ?? tol(-25, 0, 22, 40, 'C'),
    warmestMonthC: overrides.warmestMonthC ?? tol(2, 14, 34, 50, 'C'),
    rainMmYr: overrides.rainMmYr ?? tol(0, 400, 2200, 8000, 'mm/yr'),
    lightShare: overrides.lightShare ?? tol(0, 0.15, 1.0, 2.0, 'share'),
    soilShare: overrides.soilShare ?? tol(0, 0.1, 0.9, 1.0, 'share'),
    saltPpt: overrides.saltPpt ?? tol(0, 0, 38, 50, 'ppt'),
    depthM: overrides.depthM ?? tol(0, 0, 50, 200, 'm'),
    gravityMS2: overrides.gravityMS2 ?? tol(1.5, 4.0, 18.0, 32.0, 'm/s2'),
    pressurePa: overrides.pressurePa ?? tol(8000, 40000, 350000, 2.5e7, 'Pa'),
    oxygenShare: overrides.oxygenShare ?? tol(0.05, 0.14, 0.30, 0.45, 'share'),
  };
}

export function makeBodyMetrics(
  massKg: number,
  heightM: number,
  lengthM: number,
  canopyRadiusM: number,
  speedMS: number,
  groupSize = 4,
  lai = 0,
): SpeciesBody {
  // source: Kleiber 1932 Hilgardia 6:315-353 basal metabolic rate B ~ 3.4 * M^0.75 W
  const metabolicW = 3.4 * pow(Math.max(1e-4, massKg), 0.75);
  const generationYr = Math.max(0.25, 1.1 * pow(Math.max(1e-3, massKg), 0.25));
  const homeRangeM2 = speedMS > 0.01 ? Math.max(10, 450 * pow(massKg, 1.05)) : Math.PI * Math.max(0.5, canopyRadiusM * 2) ** 2;
  return {
    massKg: qty(massKg, 'kg'),
    heightM: qty(heightM, 'm'),
    lengthM: qty(lengthM, 'm'),
    canopyRadiusM: qty(canopyRadiusM, 'm'),
    metabolicW: qty(metabolicW, 'W'),
    speedMS: qty(speedMS, 'm/s'),
    groupSize: qty(groupSize, '1', 1, 4),
    homeRangeM2: qty(homeRangeM2, 'm2'),
    lai: qty(lai, 'm2/m2'),
    generationYr: qty(generationYr, 'yr'),
  };
}

export interface WindHomeConditions {
  readonly seed: number;
  readonly windSpeedMS: number;
  readonly airDensityKgM3: number;
  readonly starLightFluxWM2: number;
  readonly gravityMS2?: number;
  readonly temperatureC?: number;
  readonly pressurePa?: number;
  readonly canyonChannelBoost?: number;
  readonly imaginedLife?: boolean;
}

export interface ReefSpotConditions {
  readonly seed: number;
  readonly depthM: number;
  readonly surfaceLightShare?: number;
  readonly kdPerM?: number;
  readonly flowShare?: number;
  readonly steepShare?: number;
  readonly temperatureC?: number;
  readonly ventActivityShare?: number;
}

export type HomeQuery =
  | { readonly home: 'giants-air'; readonly seed?: number; readonly air?: AloftAir; readonly imaginedLife?: boolean }
  | { readonly home: 'rock-world'; readonly world?: RockWorldRec; readonly basinDepthM?: number; readonly ventShare?: number; readonly imaginedLife?: boolean }
  | { readonly home: 'other-chemistry'; readonly place?: OtherId | 'sky-rope'; readonly seed?: number; readonly imaginedLife?: boolean }
  | { readonly home: 'wild-seas'; readonly sea?: Partial<WildSeaInput>; readonly imaginedLife?: boolean }
  | { readonly home: 'wind-fed'; readonly wind: WindHomeConditions }
  | { readonly home: 'reef'; readonly reef: ReefSpotConditions };

export interface WindEnergyBudget {
  readonly windKineticFluxWM2: number;
  readonly harvestableWindWM2: number;
  readonly usablePhotosyntheticWM2: number;
  readonly windBeatsLight: boolean;
  readonly wakeShadowLengthM: number;
}

// source: briefs_jobs_wind-life.md — wind kinetic power flux 0.5 * rho * v^3 * eta_bio (eta_bio = 0.038 << Betz 0.593) vs photosynthetic yield (eta_photo = 0.045)
export function evaluateWindLifeBudget(cond: WindHomeConditions, canopyWidthM = 1.5): WindEnergyBudget {
  const effectiveWindMS = cond.windSpeedMS * (1 + 0.45 * (cond.canyonChannelBoost ?? 0));
  const windKineticFluxWM2 = 0.5 * cond.airDensityKgM3 * effectiveWindMS * effectiveWindMS * effectiveWindMS;
  const harvestableWindWM2 = windKineticFluxWM2 * 0.038;
  const usablePhotosyntheticWM2 = Math.max(0, cond.starLightFluxWM2) * 0.045;
  return {
    windKineticFluxWM2,
    harvestableWindWM2,
    usablePhotosyntheticWM2,
    windBeatsLight: harvestableWindWM2 >= 1.5 && harvestableWindWM2 > usablePhotosyntheticWM2,
    wakeShadowLengthM: canopyWidthM * 7.5,
  };
}

export interface HomePlacementReport {
  readonly home: HomeKind;
  readonly enabled: boolean;
  readonly reasonIfEmpty?: string;
  readonly species: readonly SpeciesRecord[];
}
