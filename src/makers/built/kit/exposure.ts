import { clamp } from '../../../core/math/vec';

// source: exponential relaxation with constant loss per remaining unit. Half-life uses ln(2) time constants.
export function remaining(elapsed: number, lifetime: number, rate = 1) {
  return Math.exp(-rate * elapsed / lifetime);
}

// source: space-works estimates of unkept seals, cells, spin and joint lives in sunlight.
export function durability(strengthFactor: number, starFluxWm2: number) {
  const exposure = Math.sqrt(clamp(starFluxWm2 / 1361, 0.25, 4.5));
  return {
    sealHalfLifeYears: 14 * strengthFactor / exposure,
    powerDecayYears: 18 * strengthFactor,
    spinHalfLifeYears: 48000 * strengthFactor,
    breakupOnsetYears: 850 * strengthFactor * strengthFactor / exposure,
  };
}

export const sealedShare = (years: number, sealHalfLifeYears: number) => remaining(years, sealHalfLifeYears, Math.LN2);

export function unkept(years: number, scales: ReturnType<typeof durability>) {
  const breakupRatio = years / scales.breakupOnsetYears;
  return {
    pressureShare: sealedShare(years, scales.sealHalfLifeYears),
    powerShare: remaining(years, scales.powerDecayYears),
    spinShare: remaining(years, scales.spinHalfLifeYears, Math.LN2),
    breakupRatio,
    intactShare: breakupRatio < 1 ? 1 : clamp(remaining(breakupRatio - 1, 1, 0.35), 0.08, 0.92),
  };
}

// source: ways/roads traffic index, at least 0.05 tracks per trip.
export const trafficWear = (trips: number, leavesWear: number) => trips * Math.max(0.05, leavesWear);

export interface SurfaceLife {
  readonly spanYears: number;
  readonly lossYears?: number;
  readonly change?: { readonly afterYears: number; readonly to: string };
  readonly tone?: readonly [number, number, number];
  readonly swell?: number;
  readonly eat?: number;
  readonly erosion?: { readonly afterYears: number; readonly extra: number };
}

export function alterSurface(id: string, years: number, life: SurfaceLife) {
  const share = clamp(years / life.spanYears, 0, 1);
  const [red, green, blue] = life.tone ?? [0, 0, 0];
  const tone: [number, number, number] = [1 + red * share, 1 + green * share, 1 + blue * share];
  const { erosion, change } = life;
  return {
    to: change && years > change.afterYears ? change.to : id,
    tone, swell: (life.swell ?? 0) * share,
    eat: (life.eat ?? 0) * share + (erosion && years > erosion.afterYears ? erosion.extra : 0),
    lost: life.lossYears !== undefined && years > life.lossYears,
  };
}

// source: cloud/alien-technology 94dbad229, edge exposure and dirt retained by negative curvature.
export function edgeWear(bend: number, edge: number, grime: number) {
  return 1 + edge * clamp(bend * 2.2 - 0.12, 0, 1) - grime * clamp(-bend * 2.5, 0, 1);
}

export const wearShare = (condition: number) => 1 - condition;



// source: space works breakup model, keep the earliest installed load-bearing parts.
export function remnants<T>(ordered: readonly T[], intactShare: number, structural: (part: T) => boolean) {
  const keepCount = Math.max(1, Math.round(ordered.length * intactShare));
  return ordered.filter(structural).slice(0, keepCount);
}
