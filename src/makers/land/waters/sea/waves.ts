import { eastNorthAt } from '../compass';
import type { Moment } from '../../../../universe/time/clock';
import { clamp, smooth } from '../../terrain/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { LiquidRecord } from '../liquids';
import {
  dispersionOmegaRadS,
  integrateSpectrumBand,
  significantWaveHeightM,
  waveShape,
  type GasOverLiquid,
  type SwellTrain,
  type WaveShape,
  type WaveState,
} from '../light/spectrum';
import { evaluateSwash, evaluateWaveFoam, stockdonSetupAndSwashM } from './swash';
import { buildWaveModes, evaluate3DLatticeModes, latticeSizeM as latticeOf, swellsOverBed, windOverBed, type WaveMode } from './wave-modes';

export type WaveLodLevel = 'orbit' | 'groups' | 'waves';
export type BreakerKind = 'none' | 'spilling' | 'plunging' | 'surging';

export interface WaveQueryInput {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly liquid: LiquidRecord;
  readonly liquidDensityKgM3: number;
  readonly gas: GasOverLiquid;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly fetchM: number;
  readonly durationHours: number;
  readonly stillLevelM: number;
  readonly bedHeightM: number;
  readonly bedGradEast: number;
  readonly bedGradNorth: number;
  readonly swells: readonly SwellTrain[];
  readonly iceCalmShare: number;
  readonly iceCoverShare: number;
  readonly footprintM: number;
  readonly localEastOffsetM?: number;
  readonly localNorthOffsetM?: number;
  readonly bodyPositionM?: Vector3;
}

export interface WaveReading {
  readonly lod: WaveLodLevel;
  readonly heightM: number;
  readonly oscillationM: number;
  readonly setupM: number;
  readonly swashDepthM: number;
  readonly horizontalEastM: number;
  readonly horizontalNorthM: number;
  readonly slopeEast: number;
  readonly slopeNorth: number;
  readonly unresolvedSlopeVariance: number;
  readonly resolvedSlopeVariance: number;
  readonly totalSlopeVariance: number;
  readonly unresolvedHeightVarianceM2: number;
  readonly resolvedHeightVarianceM2: number;
  readonly totalHeightVarianceM2: number;
  readonly totalEnergyJPerM2: number;
  readonly significantHeightM: number;
  readonly swellSignificantHeightM: number;
  readonly peakWavelengthM: number;
  readonly peakPeriodS: number;
  readonly directionEast: number;
  readonly directionNorth: number;
  readonly foldJacobian: number;
  readonly breakingShare: number;
  readonly breakerKind: BreakerKind;
  readonly iribarrenNumber: number;
  readonly windMS: readonly [east: number, north: number];
  readonly meanFoamShare: number;
  readonly washFoamShare: number;
  readonly washFreshShare: number;
  readonly foamShare: number;
  readonly freshFoamShare: number;
  readonly bubblePlumeShare: number;
  readonly shoreWetnessShare: number;
  readonly modes: readonly WaveMode[];
  readonly windSea: { readonly shape: WaveShape; readonly share: number; readonly directionRad: number };
  readonly swells: readonly SwellTrain[];
  readonly seed: number;
}

// source: src/makers/land/sea/rust/src/tiles.rs, foam.rs, shore.rs and coast/sea.rs
export function waterWavesAt(dir: Vector3, input: WaveQueryInput, at: Moment): WaveReading {
  const [east, north] = eastNorthAt(dir);
  const windSpeed = Math.hypot(input.windEastMS, input.windNorthMS);
  const windDirRad = windSpeed > 1e-4 ? Math.atan2(input.windNorthMS, input.windEastMS) : 0;
  const stillDepthM = input.stillLevelM - input.bedHeightM;
  const beachSlope = clamp(Math.hypot(input.bedGradEast, input.bedGradNorth), 0.012, 0.45);
  const gradNorm = Math.hypot(input.bedGradEast, input.bedGradNorth);
  const shoreUpEast = gradNorm > 1e-5 ? input.bedGradEast / gradNorm : Math.cos(windDirRad);
  const shoreUpNorth = gradNorm > 1e-5 ? input.bedGradNorth / gradNorm : Math.sin(windDirRad);
  const shoreAngleRad = Math.atan2(shoreUpNorth, shoreUpEast);

  const deepState: WaveState = {
    liquid: input.liquid,
    liquidDensityKgM3: input.liquidDensityKgM3,
    gas: input.gas,
    gravityMS2: input.gravityMS2,
    windSpeed10mMS: windSpeed,
    fetchM: input.fetchM,
    durationHours: input.durationHours,
    depthM: 1000,
  };
  const deepShape = waveShape(deepState);
  const windDeepHsM = significantWaveHeightM(deepShape) * input.iceCalmShare;

  let swellVarianceM2 = 0;
  let dominantSwellPeriodS = 0;
  let dominantSwellDirRad = windDirRad;
  let bestSwellHs = 0;
  for (const sw of input.swells) {
    const dampedHs = sw.significantHeightM * (1 - 0.55 * input.iceCoverShare);
    swellVarianceM2 += (dampedHs * dampedHs) / 16;
    if (dampedHs > bestSwellHs) {
      bestSwellHs = dampedHs;
      const kSw = (2 * Math.PI) / Math.max(sw.wavelengthM, 1);
      const omSw = dispersionOmegaRadS(deepState, kSw);
      dominantSwellPeriodS = omSw > 1e-6 ? (2 * Math.PI) / omSw : 10;
      dominantSwellDirRad = sw.directionRad;
    }
  }
  const swellHsM = 4 * Math.sqrt(swellVarianceM2);
  const combinedDeepHsM = Math.hypot(windDeepHsM, swellHsM);
  const peakKp = deepShape.peakWavenumberPerM;
  const windPeakWavelengthM = (2 * Math.PI) / Math.max(peakKp, 1e-5);
  const windPeakOmega = dispersionOmegaRadS(deepState, peakKp);
  const windPeakPeriodS = windPeakOmega > 1e-6 ? (2 * Math.PI) / windPeakOmega : 6;
  const peakWavelengthM = swellHsM > windDeepHsM && input.swells[0] ? input.swells[0].wavelengthM : windPeakWavelengthM;
  const peakPeriodS = swellHsM > windDeepHsM && dominantSwellPeriodS > 0 ? dominantSwellPeriodS : windPeakPeriodS;
  const primaryDirRad = swellHsM > windDeepHsM ? dominantSwellDirRad : windDirRad;

  const breakerDepthM = Math.max(0.25, combinedDeepHsM / 0.78);
  const { setupMaxM, swashScaleM } = stockdonSetupAndSwashM(beachSlope, combinedDeepHsM, peakWavelengthM);

  const farInlandDry = stillDepthM < -3 * Math.max(swashScaleM, 0.25) - 0.5;
  if (farInlandDry || (combinedDeepHsM < 1e-5 && stillDepthM <= 0)) {
    return {
      lod: 'orbit',
      heightM: 0,
      oscillationM: 0,
      setupM: 0,
      swashDepthM: 0,
      horizontalEastM: 0,
      horizontalNorthM: 0,
      slopeEast: 0,
      slopeNorth: 0,
      unresolvedSlopeVariance: 0,
      resolvedSlopeVariance: 0,
      totalSlopeVariance: 0,
      unresolvedHeightVarianceM2: 0,
      resolvedHeightVarianceM2: 0,
      totalHeightVarianceM2: 0,
      totalEnergyJPerM2: 0,
      significantHeightM: 0,
      swellSignificantHeightM: 0,
      peakWavelengthM,
      peakPeriodS,
      directionEast: Math.cos(primaryDirRad),
      directionNorth: Math.sin(primaryDirRad),
      foldJacobian: 1,
      breakingShare: 0,
      breakerKind: 'none',
      iribarrenNumber: 0,
      windMS: [input.windEastMS, input.windNorthMS],
      meanFoamShare: 0,
      washFoamShare: 0,
      washFreshShare: 0,
      foamShare: 0,
      freshFoamShare: 0,
      bubblePlumeShare: 0,
      shoreWetnessShare: 0,
      modes: [],
      windSea: { shape: deepShape, share: 0, directionRad: windDirRad },
      swells: [],
      seed: input.seed,
    };
  }

  const setupM = setupMaxM * smooth(1.3 * breakerDepthM, 0, stillDepthM)
    * smooth(-2.2 * Math.max(swashScaleM, 0.2), -0.05, stillDepthM);
  const effectiveDepthM = stillDepthM + setupM;
  const localDepthForSpectrumM = Math.max(effectiveDepthM, 0.15);

  const localState: WaveState = { ...deepState, depthM: localDepthForSpectrumM };
  const localShape = waveShape(localState);

  const gScale = 9.81 / Math.max(input.gravityMS2, 0.2);
  const kMin = (2 * Math.PI) / (520 * gScale);
  const kMax = Math.min(2 * Math.PI / 0.14, localShape.capillaryWavenumberPerM * 0.65);
  const calmSq = input.iceCalmShare * input.iceCalmShare;

  const tailBand = integrateSpectrumBand(localShape, kMax, Math.max(kMax * 16, localShape.capillaryWavenumberPerM * 8), 24);
  const lowBand = integrateSpectrumBand(localShape, Math.min(kMin * 0.125, localShape.peakWavenumberPerM / 8), kMin, 12);

  const footprintM = Math.max(input.footprintM, 1e-3);
  const lod: WaveLodLevel = footprintM > 3.5 * peakWavelengthM
    ? 'orbit'
    : footprintM > 0.18 * peakWavelengthM
      ? 'groups'
      : 'waves';

  const offsetE = input.localEastOffsetM ?? 0;
  const offsetN = input.localNorthOffsetM ?? 0;
  const worldPosM: Vector3 = input.bodyPositionM ?? [
    dir[0] * input.radiusM + east[0] * offsetE + north[0] * offsetN,
    dir[1] * input.radiusM + east[1] * offsetE + north[1] * offsetN,
    dir[2] * input.radiusM + east[2] * offsetE + north[2] * offsetN,
  ];

  // source: Green's law shallow shoaling & WKB eikonal phase integral + Snell refraction + depth breaking gamma_b = 0.78
  const depthBreakingEnvelope = effectiveDepthM > 0 ? smooth(0, breakerDepthM, effectiveDepthM) : 0;
  const envSq = depthBreakingEnvelope * depthBreakingEnvelope;
  const refractionBlend = gradNorm > 5e-4 ? smooth(0.8 * peakWavelengthM, 0.08 * peakWavelengthM, Math.max(effectiveDepthM, 0)) : 0;

  const built = buildWaveModes({
    seed: input.seed,
    deepState,
    localShape,
    swells: input.swells,
    kMin,
    kMax,
    calmSq,
    envSq,
    depthBreakingEnvelope,
    iceCoverShare: input.iceCoverShare,
    effectiveDepthM,
    localDepthForSpectrumM,
    beachSlope,
    shoreUpEast,
    shoreUpNorth,
    shoreAngleRad,
    windDirRad,
    refractionBlend,
    footprintM,
    baseUnresolvedHeightVarM2: (tailBand.heightVarianceM2 + lowBand.heightVarianceM2) * calmSq * envSq,
    baseUnresolvedSlopeVar: (tailBand.slopeVariance + lowBand.slopeVariance) * calmSq * envSq,
  });

  const latticeSizeM = latticeOf(input.radiusM);
  const evalNow = built.modes.length > 0
    ? evaluate3DLatticeModes(worldPosM, latticeSizeM, east, north, input.seed, built.modes, at, true)
    : { heightM: 0, dispEastM: 0, dispNorthM: 0, slopeEast: 0, slopeNorth: 0, stretchEE: 0, stretchNN: 0, stretchEN: 0 };

  let oscHeightM = evalNow.heightM;
  let slopeEast = evalNow.slopeEast;
  let slopeNorth = evalNow.slopeNorth;
  if (effectiveDepthM > 0) {
    const maxOscM = 0.44 * effectiveDepthM;
    if (maxOscM > 1e-9) {
      const ratio = oscHeightM / maxOscM;
      const th = Math.tanh(ratio);
      const sech2 = 1 - th * th;
      oscHeightM = maxOscM * th;
      slopeEast *= sech2;
      slopeNorth *= sech2;
    } else {
      oscHeightM = 0;
      slopeEast = 0;
      slopeNorth = 0;
    }
  } else {
    oscHeightM = 0;
    slopeEast = 0;
    slopeNorth = 0;
  }

  const swash = evaluateSwash({
    swashScaleM,
    effectiveDepthM,
    breakerDepthM,
    gravityMS2: input.gravityMS2,
    worldPosM,
    peakPeriodS,
    iceCoverShare: input.iceCoverShare,
    at,
  });

  const heightM = setupM + oscHeightM + swash.swashDepthM;
  const foldNow = (1 + evalNow.stretchEE) * (1 + evalNow.stretchNN) - evalNow.stretchEN * evalNow.stretchEN;

  const foam = evaluateWaveFoam({
    lod,
    windSpeed,
    foamLifeRatio: input.liquid.foamLifeRatio,
    iceCalmShare: input.iceCalmShare,
    iceCoverShare: input.iceCoverShare,
    depthBreakingEnvelope,
    effectiveDepthM,
    breakerDepthM,
    footprintM,
    combinedDeepHsM,
    beachSlope,
    peakWavelengthM,
    oscHeightM,
    resolvedSlopeVariance: built.resolvedSlopeVariance,
    swashFoamShare: swash.swashFoamShare,
    swashFreshShare: swash.swashFreshShare,
    modes: built.modes,
    evalNow,
    worldPosM,
    latticeSizeM,
    east,
    north,
    seed: input.seed,
    at,
  });

  const totalHeightVarianceM2 = built.resolvedHeightVarianceM2 + built.unresolvedHeightVarianceM2;
  const totalSlopeVariance = built.resolvedSlopeVariance + built.unresolvedSlopeVariance;
  const totalEnergyJPerM2 = input.liquidDensityKgM3 * input.gravityMS2 * totalHeightVarianceM2;
  const localHsM = 4 * Math.sqrt(Math.max(0, totalHeightVarianceM2));

  return {
    lod,
    modes: built.modes,
    windSea: { shape: localShape, share: calmSq * envSq, directionRad: windOverBed(windDirRad, shoreAngleRad, refractionBlend) },
    swells: swellsOverBed(input.swells, input.iceCoverShare, depthBreakingEnvelope, localDepthForSpectrumM, shoreAngleRad, refractionBlend),
    seed: input.seed,
    heightM,
    oscillationM: oscHeightM,
    setupM,
    swashDepthM: swash.swashDepthM,
    horizontalEastM: evalNow.dispEastM * depthBreakingEnvelope,
    horizontalNorthM: evalNow.dispNorthM * depthBreakingEnvelope,
    slopeEast,
    slopeNorth,
    unresolvedSlopeVariance: built.unresolvedSlopeVariance,
    resolvedSlopeVariance: built.resolvedSlopeVariance,
    totalSlopeVariance,
    unresolvedHeightVarianceM2: built.unresolvedHeightVarianceM2,
    resolvedHeightVarianceM2: built.resolvedHeightVarianceM2,
    totalHeightVarianceM2,
    totalEnergyJPerM2,
    significantHeightM: localHsM,
    swellSignificantHeightM: swellHsM * depthBreakingEnvelope,
    peakWavelengthM,
    peakPeriodS,
    directionEast: Math.cos(primaryDirRad),
    directionNorth: Math.sin(primaryDirRad),
    foldJacobian: foldNow,
    breakingShare: foam.breakingShare,
    breakerKind: foam.breakerKind,
    iribarrenNumber: foam.iribarrenNumber,
    windMS: [input.windEastMS, input.windNorthMS],
    meanFoamShare: foam.meanFoamShare,
    washFoamShare: swash.swashFoamShare,
    washFreshShare: swash.swashFreshShare,
    foamShare: foam.foamShare,
    freshFoamShare: foam.freshFoamShare,
    bubblePlumeShare: foam.bubblePlumeShare,
    shoreWetnessShare: swash.shoreWetnessShare,
  };
}
