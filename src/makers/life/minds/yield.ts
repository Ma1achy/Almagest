import { pow } from '../../../core/math/det';
import { clampScalar, PI_RAD, smoothStep } from './math';
import type { MindRecord } from './record';

export interface SpeciesPopulation {
  readonly record: MindRecord;
  readonly groupCount: number;
  readonly slotsPerGroup: number;
  readonly capacityTotal: number;
  readonly comfortShare?: number;
}

export function slotsInGroup({ slotsPerGroup, capacityTotal, groupCount }: Pick<SpeciesPopulation, 'slotsPerGroup' | 'capacityTotal' | 'groupCount'>, group: number): number {
  const smaller = slotsPerGroup * groupCount - capacityTotal;
  return slotsPerGroup - Number(group >= groupCount - smaller);
}

export function thermalComfortShare(kelvin: number, warmthRangeK: readonly [number, number]): number {
  const [minK, maxK] = warmthRangeK;
  if (kelvin < minK - 12 || kelvin > maxK + 12) return 0;
  const warmIn = smoothStep(minK - 12, minK + 4, kelvin);
  const coolOut = 1 - smoothStep(maxK - 4, maxK + 12, kelvin);
  return warmIn * coolOut;
}

// source: Damuth 1981 (Nature 290:699-700) mammalian density D = 10^4.23 * M_g^-0.75 km^-2 at reference NPP 0.6 kg C m^-2 yr^-1; Lindeman 1942 trophic transfer for carnivores
const DAMUTH_INTERCEPT = 16982.43652461744;
const REFERENCE_YIELD_KG_C_M2_YR = 0.6;

export function populationFromYield(
  records: readonly MindRecord[],
  areaKm2: number,
  yieldKgCm2Yr: number,
  meanKelvin: number,
  openDryShare: number,
): SpeciesPopulation[] {
  if (yieldKgCm2Yr <= 0 || areaKm2 <= 0 || openDryShare <= 0) {
    return records.map(record => ({
      record,
      groupCount: 0,
      slotsPerGroup: 0,
      capacityTotal: 0,
      comfortShare: 0,
    }));
  }

  const effectiveLandYield = yieldKgCm2Yr * clampScalar(openDryShare, 0.05, 1);
  return records.map(record => {
    const comfortShare = thermalComfortShare(meanKelvin, record.needs.warmthRangeK);
    if (comfortShare <= 0.01) {
      return { record, groupCount: 0, slotsPerGroup: 0, capacityTotal: 0, comfortShare: 0 };
    }
    const massGrams = Math.max(10, record.body.massKg * 1000);
    const trophic = record.needs.diet === 'hunt'
      ? Math.min(record.needs.trophicFactor, 0.025)
      : record.needs.trophicFactor;
    const rawDensityPerKm2 =
      DAMUTH_INTERCEPT * pow(massGrams, -0.75) * trophic * (effectiveLandYield / REFERENCE_YIELD_KG_C_M2_YR) * comfortShare;

    // source: territorial packing area pi * r^2 with 2.5x..3.5x spacing buffer between group ranges
    const homeRadiusKm = record.bonds.homeRadiusM / 1000, homeAreaKm2 = Math.max(0.04, PI_RAD * homeRadiusKm * homeRadiusKm);
    const maxGroupsByTerritory = record.bonds.territorial
      ? clampScalar(Math.round(areaKm2 / (homeAreaKm2 * 2.5)), 1, 6)
      : clampScalar(Math.round(areaKm2 / (homeAreaKm2 * 3.5)), 2, 8);

    const rawTotal = Math.round(rawDensityPerKm2 * areaKm2);
    const maxTotal = maxGroupsByTerritory * record.bonds.groupMax;
    const capacityTotal = clampScalar(rawTotal, rawDensityPerKm2 * areaKm2 >= 0.5 ? record.bonds.groupMin : 0, maxTotal);
    if (capacityTotal < 1) {
      return { record, groupCount: 0, slotsPerGroup: 0, capacityTotal: 0, comfortShare };
    }

    const idealGroupSize = Math.max(1, Math.round(0.65 * record.bonds.groupMax + 0.35 * record.bonds.groupMin));
    const groupCount = clampScalar(Math.round(capacityTotal / idealGroupSize), 1, maxGroupsByTerritory);
    const slotsPerGroup = clampScalar(
      Math.round(capacityTotal / groupCount),
      1,
      record.bonds.groupMax,
    );

    return {
      record,
      groupCount,
      slotsPerGroup,
      capacityTotal: groupCount * slotsPerGroup,
      comfortShare,
    };
  });
}
