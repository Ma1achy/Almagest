import { positivePower } from '../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../core/result';

interface BasinMark {
  readonly levelM: number;
  readonly storedM3: number;
}

export interface LakeBasin {
  readonly survey: readonly BasinMark[];
  readonly spillLevelM: number;
  readonly outletWidthM: number;
  readonly dischargeCoefficient: number;
  readonly gravityMS2: number;
}

interface WaterBalance {
  readonly storedM3: number;
  readonly inflowM3: number;
  readonly evaporationDemandM3: number;
  readonly durationS: number;
}

export interface LakeRelease {
  readonly levelM: number;
  readonly storedM3: number;
  readonly evaporatedM3: number;
  readonly releasedM3: number;
  readonly releaseM3S: number;
}

type StorageFault =
  | { readonly kind: 'bad-basin-survey' }
  | { readonly kind: 'bad-water-balance' }
  | { readonly kind: 'above-basin-survey'; readonly maxLevelM: number; readonly excessM3: number };

function levelOf(survey: readonly BasinMark[], storedM3: number): number {
  let low = 0, high = survey.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >>> 1;
    if (survey[middle]!.storedM3 > storedM3) high = middle;
    else low = middle;
  }
  const a = survey[low]!, b = survey[high]!;
  const filled = (storedM3 - a.storedM3) / (b.storedM3 - a.storedM3);
  return a.levelM + filled * (b.levelM - a.levelM);
}

// source: level-pool continuity with a rectangular free-flow weir, Q = (2/3) C_d W sqrt(2g) H^(3/2), discretized with backward Euler.
export function lakeRelease(basin: LakeBasin, balance: WaterBalance): Result<LakeRelease, StorageFault> {
  const { survey, spillLevelM, outletWidthM, dischargeCoefficient, gravityMS2 } = basin;
  if (survey.length < 2 || survey[0]!.storedM3 !== 0 ||
      !survey.every(({ levelM, storedM3 }, i) => Number.isFinite(levelM + storedM3) &&
        (!i || levelM > survey[i - 1]!.levelM && storedM3 > survey[i - 1]!.storedM3)) ||
      !Number.isFinite(spillLevelM + outletWidthM + dischargeCoefficient + gravityMS2) ||
      spillLevelM < survey[0]!.levelM || outletWidthM < 0 || dischargeCoefficient < 0 || gravityMS2 <= 0) {
    return failed({ kind: 'bad-basin-survey' });
  }
  const { storedM3, inflowM3, evaporationDemandM3, durationS } = balance;
  const totalM3 = storedM3 + inflowM3;
  if (!Number.isFinite(totalM3 + evaporationDemandM3 + durationS) ||
      storedM3 < 0 || inflowM3 < 0 || evaporationDemandM3 < 0 || durationS <= 0) {
    return failed({ kind: 'bad-water-balance' });
  }
  const evaporatedM3 = Math.min(totalM3, evaporationDemandM3);
  const availableM3 = totalM3 - evaporatedM3;
  const weir = 2 / 3 * dischargeCoefficient * outletWidthM * Math.sqrt(2 * gravityMS2);
  const requiredM3 = (volumeM3: number) => {
    const headM = Math.max(0, levelOf(survey, volumeM3) - spillLevelM);
    return volumeM3 + durationS * weir * positivePower(headM, 1.5);
  };
  const limit = survey[survey.length - 1]!;
  let highM3 = Math.min(availableM3, limit.storedM3);
  const excessM3 = availableM3 - requiredM3(highM3);
  if (excessM3 > 0) return failed({ kind: 'above-basin-survey', maxLevelM: limit.levelM, excessM3 });
  if (excessM3 < 0) {
    let lowM3 = 0;
    for (;;) {
      const middleM3 = lowM3 + (highM3 - lowM3) / 2;
      if (middleM3 === lowM3 || middleM3 === highM3) break;
      if (requiredM3(middleM3) < availableM3) lowM3 = middleM3;
      else highM3 = middleM3;
    }
  }
  const releasedM3 = availableM3 - highM3;
  return succeeded({
    levelM: levelOf(survey, highM3), storedM3: highM3,
    evaporatedM3, releasedM3, releaseM3S: releasedM3 / durationS,
  });
}
