import { clamp } from '../../../universe/systems/air/climate/math';

export const CLIMATE_ZONES = [
  'Ice',
  'Tundra',
  'Cold desert',
  'Boreal forest',
  'Steppe',
  'Temperate forest',
  'Temperate rainforest',
  'Hot desert',
  'Savanna',
  'Dry tropical forest',
  'Tropical rainforest',
  'Ocean',
  'Sea ice',
] as const;

export type ClimateZoneName = typeof CLIMATE_ZONES[number];

// source: Holdridge 1967 potential evapotranspiration ratio PET / P, clamped to finite positive log range
export function drynessIndex(annualPetMYr: number, annualRainMYr: number, meanTempK: number): number {
  const holdridgePetM = 0.05893 * clamp(meanTempK - 273.15, 0, 30);
  const petM = annualPetMYr > 0 ? annualPetMYr : holdridgePetM;
  return clamp(Math.max(petM, 0.05) / Math.max(annualRainMYr, 0.005), 0.05, 100);
}

// source: physical climate zones from monthly warmth, rain, dryness, snow/ice (Holdridge 1967 & Köppen-Geiger thresholds)
export function classifyClimateZone(params: {
  isSea: boolean;
  seaIceCover: number;
  glacierIceCover: number;
  meanTempK: number;
  warmestMonthK: number;
  annualRainMYr: number;
  dryness: number;
  hasWater: boolean;
}): number {
  if (params.isSea) return params.seaIceCover > 0.5 ? 12 : 11;
  const meanC = params.meanTempK - 273.15;
  const warmC = params.warmestMonthK - 273.15;
  if (params.glacierIceCover > 0.5 || warmC < 0) return 0;
  if (!params.hasWater) return meanC < 18 ? 2 : 7;
  if (warmC < 10) return 1;
  const rainMm = params.annualRainMYr * 1000;
  const dry = params.dryness;
  if (meanC < 4.5) return dry > 2.5 || rainMm < 200 ? 2 : 3;
  if (meanC < 18) {
    if (dry > 2.8 || rainMm < 220) return 2;
    if (dry > 1.35) return 4;
    if (dry <= 0.7 && rainMm >= 1500) return 6;
    return 5;
  }
  if (dry > 3.0 || rainMm < 250) return 7;
  if (dry > 1.4) return 8;
  if (dry > 0.85) return 9;
  return 10;
}
