import { moment, phase, rate, steps, type Moment } from '../../../../universe/time/clock';
import { clamp, sat, smooth } from '../../terrain/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { streakShare, whitecapShare } from '../light/spectrum';
import { evaluate3DLatticeModes, type CornerWaveEval, type WaveMode } from './wave-modes';
import type { BreakerKind, WaveLodLevel } from './waves';

const FOAM_DECAY_PER_S = 0.080;
const FOAM_WINDOW_S = 11.0;
const FOAM_AGES_S = [0, 0.45, 1.0, 1.8, 3.0, 5.0, 7.8, 11.0] as const;

// source: Stockdon, Holman, Howd and Sallenger 2006 empirical wave setup and swash runup parameterization
export function stockdonSetupAndSwashM(beachSlope: number, deepHsM: number, deepWavelengthM: number): {
  setupMaxM: number;
  swashScaleM: number;
} {
  if (!(deepHsM > 1e-4 && deepWavelengthM > 1e-3)) return { setupMaxM: 0, swashScaleM: 0 };
  const beta = clamp(beachSlope, 0.012, 0.45);
  const rootHL = Math.sqrt(deepHsM * deepWavelengthM);
  return {
    setupMaxM: 0.35 * beta * rootHL,
    swashScaleM: 0.75 * beta * rootHL,
  };
}

// source: OURS, ground more than three swashes and half a metre above the still water is never wetted
export const clearOfSwash = (stillDepthM: number, beachSlope: number, hsM: number, wavelengthM: number): boolean =>
  stillDepthM < -3 * Math.max(stockdonSetupAndSwashM(beachSlope, hsM, wavelengthM).swashScaleM, 0.25) - 0.5;

// source: Battjes 1974 Iribarren surf similarity xi = tan(beta) / sqrt(H / L_0), src/makers/land/sea/rust/src/coast/sea.rs throws
export function classifyBreaker(iribarren: number, breakingShare: number): BreakerKind {
  if (breakingShare < 0.05) return 'none';
  if (iribarren < 0.45) return 'spilling';
  if (iribarren < 2.0) return 'plunging';
  return 'surging';
}

// source: Shen and Meyer 1963 / Stockdon 2006 swash sheet runup continuous across effectiveDepthM = 0, src/makers/land/sea/rust/src/coast/sea.rs wash
export function evaluateSwash(spec: {
  readonly swashScaleM: number;
  readonly effectiveDepthM: number;
  readonly breakerDepthM: number;
  readonly gravityMS2: number;
  readonly worldPosM: Vector3;
  readonly peakPeriodS: number;
  readonly iceCoverShare: number;
  readonly at: Moment;
}): {
  readonly swashDepthM: number;
  readonly shoreWetnessShare: number;
  readonly swashFoamShare: number;
  readonly swashFreshShare: number;
} {
  const { swashScaleM, effectiveDepthM, breakerDepthM, gravityMS2, worldPosM, peakPeriodS, iceCoverShare, at } = spec;
  let swashDepthM = 0;
  let shoreWetnessShare = effectiveDepthM > 0 ? 1 : 0;
  let swashFoamShare = 0;
  let swashFreshShare = 0;

  if (swashScaleM > 0.005 && effectiveDepthM < 1.4 * breakerDepthM) {
    const cuspK = 0.045 * Math.sqrt(Math.max(gravityMS2, 0.2) / 9.81);
    const alongPhase = 0.12 * Math.sin(worldPosM[0] * cuspK - worldPosM[1] * 0.78 * cuspK + worldPosM[2] * 0.91 * cuspK);
    const clampedP = clamp(peakPeriodS, 2.5, 25);
    const fIdx = clamp(Math.log(clampedP / 2.5) / Math.log(1.35), 0, 7.999);
    const k0 = Math.floor(fIdx);
    const alpha = smooth(0, 1, fIdx - k0);
    const swashEvalAt = (bin: number): [reachShare: number, groupVal: number, risingShare: number] => {
      const fixedPeriodS = 2.5 * Math.pow(1.35, bin);
      const turn = phase(at, rate(fixedPeriodS)) + alongPhase;
      const u = turn - Math.floor(turn);
      const prof = u < 0.44 ? u / 0.44 : 1 - (u - 0.44) / 0.56;
      const reach = 1 - (1 - prof) * (1 - prof);
      const grp = 0.85 + 0.25 * Math.sin(2 * Math.PI * phase(at, rate(fixedPeriodS * 4.5)));
      const rising = smooth(0.56, 0.40, u);
      return [reach, grp, rising];
    };
    const [reach0, grp0, rise0] = swashEvalAt(k0);
    const [reach1, grp1, rise1] = swashEvalAt(k0 + 1);
    const reachShare = reach0 * (1 - alpha) + reach1 * alpha;
    const groupFactor = grp0 * (1 - alpha) + grp1 * alpha;
    const risingShare = rise0 * (1 - alpha) + rise1 * alpha;

    const maxRunupM = 0.55 * swashScaleM * groupFactor * (1 - 0.8 * iceCoverShare);
    const currentReachM = maxRunupM * reachShare;
    const beachAboveSetupM = Math.max(0, -effectiveDepthM);
    const excessM = currentReachM - beachAboveSetupM;
    const zoneFade = smooth(1.4 * breakerDepthM, 0.15 * breakerDepthM, effectiveDepthM);
    if (excessM > 0 && zoneFade > 0) {
      swashDepthM = excessM * smooth(0, 0.25 * Math.max(maxRunupM, 0.03), excessM) * 0.32 * zoneFade;
      const hem = Math.exp(-excessM / Math.max(0.03, 0.12 * maxRunupM));
      swashFoamShare = sat(zoneFade * (0.85 * hem + 0.25 * Math.exp(-excessM / Math.max(0.12, 0.4 * maxRunupM))));
      swashFreshShare = sat(zoneFade * hem * (0.25 + 0.60 * risingShare));
    }
    if (effectiveDepthM <= 0 && maxRunupM > 1e-4) {
      shoreWetnessShare = smooth(1.12 * maxRunupM + 0.03, 0.82 * maxRunupM, beachAboveSetupM);
    }
  }

  return { swashDepthM, shoreWetnessShare, swashFoamShare, swashFreshShare };
}

// source: open-sea whitecap + fold-history window G = max_a (compression(t - a) - a * RATE * sg) over 11 s, src/makers/land/sea/rust/src/waves/foam.rs
export function evaluateWaveFoam(spec: {
  readonly lod: WaveLodLevel;
  readonly windSpeed: number;
  readonly foamLifeRatio: number;
  readonly iceCalmShare: number;
  readonly iceCoverShare: number;
  readonly depthBreakingEnvelope: number;
  readonly effectiveDepthM: number;
  readonly breakerDepthM: number;
  readonly footprintM: number;
  readonly combinedDeepHsM: number;
  readonly beachSlope: number;
  readonly peakWavelengthM: number;
  readonly oscHeightM: number;
  readonly resolvedSlopeVariance: number;
  readonly swashFoamShare: number;
  readonly swashFreshShare: number;
  readonly modes: readonly WaveMode[];
  readonly evalNow: CornerWaveEval;
  readonly worldPosM: Vector3;
  readonly latticeSizeM: number;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly seed: number;
  readonly at: Moment;
}): {
  readonly iribarrenNumber: number;
  readonly breakingShare: number;
  readonly breakerKind: BreakerKind;
  readonly meanFoamShare: number;
  readonly foamShare: number;
  readonly freshFoamShare: number;
  readonly bubblePlumeShare: number;
} {
  const {
    lod, windSpeed, foamLifeRatio, iceCalmShare, iceCoverShare, depthBreakingEnvelope,
    effectiveDepthM, breakerDepthM, footprintM, combinedDeepHsM, beachSlope, peakWavelengthM,
    oscHeightM, resolvedSlopeVariance,
    modes, evalNow, worldPosM, latticeSizeM, east, north, seed, at,
  } = spec;

  const openWhitecap = whitecapShare(windSpeed, foamLifeRatio) * iceCalmShare * depthBreakingEnvelope;
  const openStreak = streakShare(windSpeed, foamLifeRatio) * iceCalmShare * depthBreakingEnvelope;
  const iribarrenNumber = combinedDeepHsM > 1e-4 ? beachSlope / Math.sqrt(combinedDeepHsM / Math.max(peakWavelengthM, 0.5)) : 0;
  // source: OURS, a surf zone is as wide as its depth over the slope of its bed, and a corner that stands for a wider piece of sea has only that share of it in foam
  const surfShare = Math.min(1, 1.25 * breakerDepthM / Math.max(beachSlope, 0.005) / Math.max(footprintM, 1e-3));
  const swashFoamShare = spec.swashFoamShare * surfShare, swashFreshShare = spec.swashFreshShare * surfShare;
  const surfZoneBreaking = effectiveDepthM > 0 && combinedDeepHsM > 0.05
    ? surfShare * smooth(1.25 * breakerDepthM, 0.55 * breakerDepthM, effectiveDepthM) * smooth(0.01, 0.12, effectiveDepthM) * (1 - 0.85 * iceCoverShare)
    : 0;

  let foamShare = sat(openWhitecap + (1 - openWhitecap) * 0.5 * openStreak);
  // source: ours, the mean of surfFoam below over the height of a wave
  const meanFoamShare = sat(Math.max(foamShare, 0.675 * surfZoneBreaking * Math.min(1.2, foamLifeRatio)));
  let freshFoamShare = 0.3 * openWhitecap;
  let bubblePlumeShare = openWhitecap;

  if (lod === 'waves' && modes.length > 0 && (openWhitecap > 1e-4 || surfZoneBreaking > 0.02) && foamLifeRatio > 0) {
    const longModes = modes.filter(m => (2 * Math.PI) / m.kPerM >= 0.8);
    const rmsSlope = Math.max(Math.sqrt(resolvedSlopeVariance), 0.04);
    let bestScore = -9;
    let bestAgeS = FOAM_WINDOW_S;
    for (const ageS of FOAM_AGES_S) {
      const pastMoment = ageS === 0 ? at : moment(at - steps(ageS));
      const pastEval = ageS === 0
        ? evalNow
        : evaluate3DLatticeModes(worldPosM, latticeSizeM, east, north, seed, longModes, pastMoment, true);
      const pastFold = (1 + pastEval.stretchEE) * (1 + pastEval.stretchNN) - pastEval.stretchEN * pastEval.stretchEN;
      const compression = 1 - pastFold;
      const decayed = compression - ageS * FOAM_DECAY_PER_S * rmsSlope * 2.4;
      if (decayed > bestScore) {
        bestScore = decayed;
        bestAgeS = ageS;
      }
    }
    const threshold = 0.22 + 0.38 * (1 - sat(openWhitecap / 0.06)) - 0.24 * surfZoneBreaking;
    const excess = (bestScore - threshold) / Math.max(0.08, 0.45 * rmsSlope);
    if (excess > 0) {
      const lifeDurationS = 7.0 * foamLifeRatio;
      const localLife = sat(excess) * 0.96 * Math.pow(Math.max(0, 1 - bestAgeS / Math.max(lifeDurationS, 0.5)), 1.25);
      foamShare = Math.max(foamShare * 0.35, localLife);
      freshFoamShare = Math.max(freshFoamShare, sat(excess) * smooth(1.8, 0.1, bestAgeS));
      bubblePlumeShare = Math.max(bubblePlumeShare, sat(0.3 + excess * 0.5) * Math.exp(-bestAgeS / 5.0));
    }
  } else if (lod === 'groups' && openWhitecap > 1e-4) {
    const groupLump = 0.5 + 0.5 * Math.sin(evalNow.heightM / Math.max(0.15 * combinedDeepHsM, 0.05));
    foamShare = sat(foamShare * (0.65 + 0.7 * groupLump));
  }

  if (surfZoneBreaking > 0) {
    const surfFoam = surfZoneBreaking
      * (0.45 + 0.45 * sat(oscHeightM / Math.max(0.15 * combinedDeepHsM, 0.05) + 0.5))
      * Math.min(1.2, foamLifeRatio);
    foamShare = sat(Math.max(foamShare, surfFoam));
    freshFoamShare = sat(Math.max(freshFoamShare, surfZoneBreaking * smooth(-0.1, 0.25, oscHeightM)));
    bubblePlumeShare = sat(Math.max(bubblePlumeShare, 0.85 * surfZoneBreaking));
  }
  foamShare = sat(Math.max(foamShare, swashFoamShare));
  freshFoamShare = sat(Math.max(freshFoamShare, swashFreshShare));

  const breakingShare = sat(Math.max(surfZoneBreaking, freshFoamShare));
  const breakerKind = classifyBreaker(iribarrenNumber, breakingShare);
  return { iribarrenNumber, breakingShare, breakerKind, meanFoamShare, foamShare, freshFoamShare, bubblePlumeShare };
}
