import { eastNorthAt } from '../compass';
import { moment, phase, rate, steps, type Moment } from '../../../universe/time/clock';
import { clamp, hash4, sat, smooth } from '../../land/noise';
import type { Vector3 } from '../../../core/light/sunlight';
import type { LiquidRecord } from '../liquids';
import {
  curvatureSpectrumB,
  directionalSpread,
  dispersionOmegaRadS,
  integrateSpectrumBand,
  significantWaveHeightM,
  streakShare,
  whitecapShare,
  waveShape,
  type GasOverLiquid,
  type SwellTrain,
  type WaveState,
} from '../light/spectrum';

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
  readonly foamShare: number;
  readonly freshFoamShare: number;
  readonly bubblePlumeShare: number;
  readonly shoreWetnessShare: number;
}

const WAVENUMBER_BINS = 16;
const ANGLE_BINS = 12;
const FOAM_DECAY_PER_S = 0.080;
const FOAM_WINDOW_S = 11.0;
const FOAM_AGES_S = [0, 0.45, 1.0, 1.8, 3.0, 5.0, 7.8, 11.0] as const;

function unitRandom(a: number, b: number, c: number, seed: number): number {
  return hash4(a, b, c, seed) / 4294967296;
}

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

// source: Battjes 1974 Iribarren surf similarity xi = tan(beta) / sqrt(H / L_0), src/makers/sea/core/src/coast/sea.rs throws
export function classifyBreaker(iribarren: number, breakingShare: number): BreakerKind {
  if (breakingShare < 0.05) return 'none';
  if (iribarren < 0.45) return 'spilling';
  if (iribarren < 2.0) return 'plunging';
  return 'surging';
}

interface CornerWaveEval {
  heightM: number;
  dispEastM: number;
  dispNorthM: number;
  slopeEast: number;
  slopeNorth: number;
  stretchEE: number;
  stretchNN: number;
  stretchEN: number;
}

function evaluateCornerModes(
  cornerSeed: number,
  relX: number,
  relY: number,
  relZ: number,
  east: Vector3,
  north: Vector3,
  modes: readonly {
    kPerM: number;
    shoalPhaseRad: number;
    shoalKScale: number;
    omegaRadS: number;
    periodS: number;
    ampM: number;
    weight: number;
    choppyScale: number;
    cosDir: number;
    sinDir: number;
    modeId: number;
  }[],
  at: Moment,
  needDerivatives: boolean,
): CornerWaveEval {
  let heightM = 0;
  let dispEastM = 0;
  let dispNorthM = 0;
  let slopeEast = 0;
  let slopeNorth = 0;
  let stretchEE = 0;
  let stretchNN = 0;
  let stretchEN = 0;

  const localEastM = relX * east[0] + relY * east[1] + relZ * east[2];
  const localNorthM = relX * north[0] + relY * north[1] + relZ * north[2];

  for (let m = 0; m < modes.length; m++) {
    const mode = modes[m]!;
    if (mode.weight <= 1e-5 || mode.ampM <= 1e-7) continue;
    const effAmp = mode.ampM * mode.weight;
    const kx = mode.kPerM * mode.cosDir;
    const ky = mode.kPerM * mode.sinDir;
    const spatialPhase = kx * localEastM + ky * localNorthM + mode.shoalPhaseRad;
    const timeTurns = phase(at, rate(mode.periodS));
    const seedPhase = 2 * Math.PI * unitRandom(mode.modeId, 17, 3, cornerSeed);
    const totalPhase = spatialPhase - 2 * Math.PI * timeTurns + seedPhase;
    const cosP = Math.cos(totalPhase);
    const sinP = Math.sin(totalPhase);

    heightM += effAmp * cosP;
    const dispAmp = effAmp * mode.choppyScale;
    dispEastM -= dispAmp * mode.cosDir * sinP;
    dispNorthM -= dispAmp * mode.sinDir * sinP;

    if (needDerivatives) {
      const kLocal = mode.kPerM * mode.shoalKScale;
      slopeEast -= effAmp * kLocal * mode.cosDir * sinP;
      slopeNorth -= effAmp * kLocal * mode.sinDir * sinP;
      const kDisp = dispAmp * kLocal;
      stretchEE -= kDisp * mode.cosDir * mode.cosDir * cosP;
      stretchNN -= kDisp * mode.sinDir * mode.sinDir * cosP;
      stretchEN -= kDisp * mode.cosDir * mode.sinDir * cosP;
    }
  }

  return { heightM, dispEastM, dispNorthM, slopeEast, slopeNorth, stretchEE, stretchNN, stretchEN };
}

function evaluate3DLatticeModes(
  worldPosM: Vector3,
  latticeSizeM: number,
  east: Vector3,
  north: Vector3,
  seed: number,
  modes: Parameters<typeof evaluateCornerModes>[6],
  at: Moment,
  needDerivatives: boolean,
): CornerWaveEval {
  const ux = worldPosM[0] / latticeSizeM;
  const uy = worldPosM[1] / latticeSizeM;
  const uz = worldPosM[2] / latticeSizeM;
  const ix = Math.floor(ux), iy = Math.floor(uy), iz = Math.floor(uz);
  const fx = ux - ix, fy = uy - iy, fz = uz - iz;
  const hx = fx * fx * (3 - 2 * fx);
  const hy = fy * fy * (3 - 2 * fy);
  const hz = fz * fz * (3 - 2 * fz);

  const wx = [1 - hx, hx] as const;
  const wy = [1 - hy, hy] as const;
  const wz = [1 - hz, hz] as const;

  let normSq = 0;
  for (let a = 0; a < 2; a++) {
    for (let b = 0; b < 2; b++) {
      for (let c = 0; c < 2; c++) {
        const w = wx[a]! * wy[b]! * wz[c]!;
        normSq += w * w;
      }
    }
  }
  const invNorm = 1 / Math.sqrt(Math.max(normSq, 1e-12));

  let heightM = 0;
  let dispEastM = 0;
  let dispNorthM = 0;
  let slopeEast = 0;
  let slopeNorth = 0;
  let stretchEE = 0;
  let stretchNN = 0;
  let stretchEN = 0;

  for (let a = 0; a < 2; a++) {
    for (let b = 0; b < 2; b++) {
      for (let c = 0; c < 2; c++) {
        const rawW = wx[a]! * wy[b]! * wz[c]!;
        if (rawW <= 0) continue;
        const w = rawW * invNorm;
        const cx = (ix + a) * latticeSizeM;
        const cy = (iy + b) * latticeSizeM;
        const cz = (iz + c) * latticeSizeM;
        const cornerSeed = hash4(ix + a, iy + b, iz + c, seed + 1409);
        const res = evaluateCornerModes(
          cornerSeed,
          worldPosM[0] - cx,
          worldPosM[1] - cy,
          worldPosM[2] - cz,
          east,
          north,
          modes,
          at,
          needDerivatives,
        );
        heightM += w * res.heightM;
        dispEastM += w * res.dispEastM;
        dispNorthM += w * res.dispNorthM;
        slopeEast += w * res.slopeEast;
        slopeNorth += w * res.slopeNorth;
        stretchEE += w * res.stretchEE;
        stretchNN += w * res.stretchNN;
        stretchEN += w * res.stretchEN;
      }
    }
  }

  return { heightM, dispEastM, dispNorthM, slopeEast, slopeNorth, stretchEE, stretchNN, stretchEN };
}

// source: src/makers/sea/core/src/tiles.rs, foam.rs, shore.rs and coast/sea.rs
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

  const deepReferenceDepthM = 1000;
  const deepState: WaveState = {
    liquid: input.liquid,
    liquidDensityKgM3: input.liquidDensityKgM3,
    gas: input.gas,
    gravityMS2: input.gravityMS2,
    windSpeed10mMS: windSpeed,
    fetchM: input.fetchM,
    durationHours: input.durationHours,
    depthM: deepReferenceDepthM,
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
      foamShare: 0,
      freshFoamShare: 0,
      bubblePlumeShare: 0,
      shoreWetnessShare: 0,
    };
  }

  const setupM = setupMaxM * smooth(1.3 * breakerDepthM, 0, stillDepthM) * smooth(-2.2 * Math.max(swashScaleM, 0.2), -0.05, stillDepthM);
  const effectiveDepthM = stillDepthM + setupM;
  const localDepthForSpectrumM = Math.max(effectiveDepthM, 0.15);

  const localState: WaveState = { ...deepState, depthM: localDepthForSpectrumM };
  const localShape = waveShape(localState);

  const gScale = 9.81 / Math.max(input.gravityMS2, 0.2);
  const kMin = (2 * Math.PI) / (520 * gScale);
  const kMax = Math.min(2 * Math.PI / 0.14, localShape.capillaryWavenumberPerM * 0.65);
  const dLnK = Math.log(kMax / kMin) / WAVENUMBER_BINS;
  const dTheta = (2 * Math.PI) / ANGLE_BINS;
  const calmSq = input.iceCalmShare * input.iceCalmShare;

  const tailBand = integrateSpectrumBand(localShape, kMax, Math.max(kMax * 16, localShape.capillaryWavenumberPerM * 8), 24);
  const tailSlopeVar = tailBand.slopeVariance * calmSq;
  const tailHeightVarM2 = tailBand.heightVarianceM2 * calmSq;
  const lowBand = integrateSpectrumBand(localShape, Math.min(kMin * 0.125, localShape.peakWavenumberPerM / 8), kMin, 12);
  const lowSlopeVar = lowBand.slopeVariance * calmSq;
  const lowHeightVarM2 = lowBand.heightVarianceM2 * calmSq;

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
  const depthBreakingEnvelope = effectiveDepthM > 0
    ? smooth(0, breakerDepthM, effectiveDepthM)
    : 0;
  const envSq = depthBreakingEnvelope * depthBreakingEnvelope;
  const refractionBlend = gradNorm > 5e-4 ? smooth(0.8 * peakWavelengthM, 0.08 * peakWavelengthM, Math.max(effectiveDepthM, 0)) : 0;

  const wkbShoalPhase = (k0: number, cosAz: number, sinAz: number): [phaseRad: number, kScale: number] => {
    const d0 = 1 / Math.max(k0, 1e-4);
    const d = Math.max(effectiveDepthM, 0);
    if (d >= d0 || beachSlope <= 1e-4) return [0, 1];
    const onshoreAlign = Math.max(0, cosAz * shoreUpEast + sinAz * shoreUpNorth);
    if (onshoreAlign <= 1e-3) return [0, 1];
    const effBeta = Math.max(beachSlope, 0.025);
    const phaseAdvance = (2 / effBeta) * (1 - Math.sqrt(k0 * d) - 0.5 * k0 * (d0 - d)) * onshoreAlign;
    const kScale = 1 + onshoreAlign * (1 / Math.sqrt(Math.max(k0 * Math.max(d, 0.08), 0.04)) - 1);
    return [phaseAdvance, clamp(kScale, 1, 3.5)];
  };

  const modes: {
    kPerM: number;
    shoalPhaseRad: number;
    shoalKScale: number;
    omegaRadS: number;
    periodS: number;
    ampM: number;
    weight: number;
    choppyScale: number;
    cosDir: number;
    sinDir: number;
    modeId: number;
  }[] = [];

  let resolvedHeightVarianceM2 = 0;
  let unresolvedHeightVarianceM2 = tailHeightVarM2 * envSq;
  let resolvedSlopeVariance = 0;
  let unresolvedSlopeVariance = tailSlopeVar * envSq;

  unresolvedHeightVarianceM2 += lowHeightVarM2 * envSq;
  unresolvedSlopeVariance += lowSlopeVar * envSq;

  const angleDiffRad = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const refractedTargetWindDir = windDirRad + refractionBlend * 0.75 * angleDiffRad(shoreAngleRad, windDirRad);

  let totalStretchVar = 0;
  const addRay = (kPerM: number, azimuthRad: number, heightVarM2: number, slopeVar: number, resWeight: number, omegaRadS: number, periodS: number, modeId: number) => {
    const w2 = resWeight * resWeight;
    resolvedHeightVarianceM2 += w2 * heightVarM2;
    unresolvedHeightVarianceM2 += (1 - w2) * heightVarM2;
    resolvedSlopeVariance += w2 * slopeVar;
    unresolvedSlopeVariance += (1 - w2) * slopeVar;

    if (resWeight <= 1e-4 || heightVarM2 <= 1e-13) return;
    const ampM = Math.sqrt(2 * heightVarM2);
    if (ampM * resWeight <= 1e-5) return;
    totalStretchVar += 0.5 * (kPerM * ampM * resWeight) ** 2;

    const cosDir = Math.cos(azimuthRad);
    const sinDir = Math.sin(azimuthRad);
    const [shoalPhaseRad, shoalKScale] = wkbShoalPhase(kPerM, cosDir, sinDir);
    modes.push({ kPerM, shoalPhaseRad, shoalKScale, omegaRadS, periodS, ampM, weight: resWeight, choppyScale: 1, cosDir, sinDir, modeId });
  };
  for (let ik = 0; ik < WAVENUMBER_BINS; ik++) {
    const k = kMin * Math.exp((ik + 0.5) * dLnK);
    const wavelengthM = (2 * Math.PI) / k;
    const bVal = curvatureSpectrumB(localShape, k) * calmSq;
    if (bVal <= 1e-14) continue;

    let dirNorm = 0;
    const dirSamples: number[] = [];
    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const az = ia * dTheta;
      const relAngle = angleDiffRad(az, refractedTargetWindDir);
      const sVal = directionalSpread(localShape, k, relAngle) * dTheta;
      dirSamples.push(sVal);
      dirNorm += sVal;
    }
    const scaleNorm = dirNorm > 1e-9 ? 1 / dirNorm : 0;

    const kd = Math.min(k * localDepthForSpectrumM, 20);
    const shoaling = kd < 2.2
      ? clamp(1 / Math.sqrt(Math.max(0.22, Math.tanh(kd) * (1 + (2 * kd) / Math.max(Math.sinh(2 * kd), 1e-5)))), 0.9, 1.65)
      : 1;
    const resWeight = smooth(1.2, 3.2, wavelengthM / footprintM);
    const omega0 = dispersionOmegaRadS(deepState, k);
    const periodS0 = omega0 > 1e-6 ? (2 * Math.PI) / omega0 : 1e6;

    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const fracAngle = dirSamples[ia]! * scaleNorm;
      const modeSlopeVar = bVal * dLnK * fracAngle * envSq;
      const modeHeightVar = (modeSlopeVar / (k * k)) * shoaling * shoaling;

      addRay(k, ia * dTheta, modeHeightVar, modeSlopeVar, resWeight, omega0, periodS0, ik * 32 + ia + 1);
    }
  }

  for (let sIdx = 0; sIdx < input.swells.length; sIdx++) {
    const sw = input.swells[sIdx]!;
    const dampedHs = sw.significantHeightM * (1 - 0.55 * input.iceCoverShare) * depthBreakingEnvelope;
    if (dampedHs <= 1e-4) continue;
    const kSw = (2 * Math.PI) / Math.max(sw.wavelengthM, 1);
    const kd = Math.min(kSw * localDepthForSpectrumM, 20);
    const shoaling = kd < 2.2
      ? clamp(1 / Math.sqrt(Math.max(0.2, Math.tanh(kd) * (1 + (2 * kd) / Math.max(Math.sinh(2 * kd), 1e-5)))), 0.95, 1.8)
      : 1;
    const resWeight = smooth(1.2, 3.2, sw.wavelengthM / footprintM);
    const targetSwDir = sw.directionRad + refractionBlend * 0.85 * angleDiffRad(shoreAngleRad, sw.directionRad);
    const spreadWidth = Math.max(sw.directionalSpreadRad, 0.28);

    let swNorm = 0;
    const swWeights: number[] = [];
    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const az = ia * dTheta;
      const da = angleDiffRad(az, targetSwDir);
      const wAz = Math.exp(-0.5 * (da / spreadWidth) ** 2);
      swWeights.push(wAz);
      swNorm += wAz;
    }
    const invSwNorm = swNorm > 1e-9 ? 1 / swNorm : 0;
    const omegaSw = dispersionOmegaRadS(deepState, kSw);
    const periodSw = omegaSw > 1e-6 ? (2 * Math.PI) / omegaSw : 12;

    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const rayShare = swWeights[ia]! * invSwNorm;
      const modeHeightVar = ((dampedHs * shoaling) ** 2 / 16) * rayShare;
      const modeSlopeVar = modeHeightVar * kSw * kSw;

      addRay(kSw, ia * dTheta, modeHeightVar, modeSlopeVar, resWeight, omegaSw, periodSw, 800 + sIdx * 32 + ia);
    }
  }

  // source: src/makers/sea/core/src/tiles.rs Sea::steady rms stretch cap at 0.17 so crests sharpen without self-crossing
  const choppyCap = Math.min(1, 0.17 / Math.max(Math.sqrt(totalStretchVar), 1e-4));
  for (let i = 0; i < modes.length; i++) {
    const m = modes[i]!;
    const kd = Math.min(m.kPerM * localDepthForSpectrumM, 20);
    const shortDamp = 1 - 0.55 * smooth(1.5, 14, m.kPerM);
    modes[i] = { ...m, choppyScale: (choppyCap * shortDamp) / Math.max(Math.tanh(kd), 0.25) };
  }

  const latticeSizeM = clamp(Math.round(input.radiusM / 2048), 250, 4096);
  const evalNow = modes.length > 0
    ? evaluate3DLatticeModes(worldPosM, latticeSizeM, east, north, input.seed, modes, at, true)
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

  // source: Shen and Meyer 1963 / Stockdon 2006 swash sheet runup continuous across effectiveDepthM = 0, src/makers/sea/core/src/coast/sea.rs wash
  let swashDepthM = 0;
  let shoreWetnessShare = effectiveDepthM > 0 ? 1 : 0;
  let swashFoamShare = 0;
  let swashFreshShare = 0;
  if (swashScaleM > 0.005 && effectiveDepthM < 1.4 * breakerDepthM) {
    const cuspK = 0.045 * Math.sqrt(Math.max(input.gravityMS2, 0.2) / 9.81);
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

    const maxRunupM = 0.55 * swashScaleM * groupFactor * (1 - 0.8 * input.iceCoverShare);
    const currentReachM = maxRunupM * reachShare;
    const beachAboveSetupM = Math.max(0, -effectiveDepthM);
    const excessM = currentReachM - beachAboveSetupM;
    const zoneFade = smooth(1.4 * breakerDepthM, 0.15 * breakerDepthM, effectiveDepthM);
    if (excessM > 0 && zoneFade > 0) {
      const sheetM = excessM * smooth(0, 0.25 * Math.max(maxRunupM, 0.03), excessM) * 0.32 * zoneFade;
      swashDepthM = sheetM;
      const hem = Math.exp(-excessM / Math.max(0.03, 0.12 * maxRunupM));
      swashFoamShare = sat(zoneFade * (0.85 * hem + 0.25 * Math.exp(-excessM / Math.max(0.12, 0.4 * maxRunupM))));
      swashFreshShare = sat(zoneFade * hem * (0.25 + 0.60 * risingShare));
    }
    if (effectiveDepthM <= 0 && maxRunupM > 1e-4) {
      shoreWetnessShare = smooth(1.12 * maxRunupM + 0.03, 0.82 * maxRunupM, beachAboveSetupM);
    }
  }

  const heightM = setupM + oscHeightM + swashDepthM;
  const foldNow = (1 + evalNow.stretchEE) * (1 + evalNow.stretchNN) - evalNow.stretchEN * evalNow.stretchEN;

  // source: open-sea whitecap + fold-history window G = max_a (compression(t - a) - a * RATE * sg) over 11 s, src/makers/sea/core/src/foam.rs
  const openWhitecap = whitecapShare(windSpeed, input.liquid.foamLifeRatio) * input.iceCalmShare * depthBreakingEnvelope;
  const openStreak = streakShare(windSpeed, input.liquid.foamLifeRatio) * input.iceCalmShare * depthBreakingEnvelope;
  const iribarrenNumber = combinedDeepHsM > 1e-4 ? beachSlope / Math.sqrt(combinedDeepHsM / Math.max(peakWavelengthM, 0.5)) : 0;
  const surfZoneBreaking = effectiveDepthM > 0 && combinedDeepHsM > 0.05
    ? smooth(1.25 * breakerDepthM, 0.55 * breakerDepthM, effectiveDepthM) * smooth(0.01, 0.12, effectiveDepthM) * (1 - 0.85 * input.iceCoverShare)
    : 0;

  let foamShare = sat(openWhitecap + (1 - openWhitecap) * 0.5 * openStreak);
  let freshFoamShare = 0.3 * openWhitecap;
  let bubblePlumeShare = openWhitecap;

  if (lod === 'waves' && modes.length > 0 && (openWhitecap > 1e-4 || surfZoneBreaking > 0.02) && input.liquid.foamLifeRatio > 0) {
    const longModes = modes.filter(m => (2 * Math.PI) / m.kPerM >= 0.8);
    const rmsSlope = Math.max(Math.sqrt(resolvedSlopeVariance), 0.04);
    let bestScore = -9;
    let bestAgeS = FOAM_WINDOW_S;
    for (const ageS of FOAM_AGES_S) {
      const pastMoment = ageS === 0 ? at : moment(at - steps(ageS));
      const pastEval = ageS === 0
        ? evalNow
        : evaluate3DLatticeModes(worldPosM, latticeSizeM, east, north, input.seed, longModes, pastMoment, true);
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
      const lifeDurationS = 7.0 * input.liquid.foamLifeRatio;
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
    const surfFoam = surfZoneBreaking * (0.45 + 0.45 * sat(oscHeightM / Math.max(0.15 * combinedDeepHsM, 0.05) + 0.5)) * Math.min(1.2, input.liquid.foamLifeRatio);
    foamShare = sat(Math.max(foamShare, surfFoam));
    freshFoamShare = sat(Math.max(freshFoamShare, surfZoneBreaking * smooth(-0.1, 0.25, oscHeightM)));
    bubblePlumeShare = sat(Math.max(bubblePlumeShare, 0.85 * surfZoneBreaking));
  }
  foamShare = sat(Math.max(foamShare, swashFoamShare));
  freshFoamShare = sat(Math.max(freshFoamShare, swashFreshShare));

  const breakingShare = sat(Math.max(surfZoneBreaking, freshFoamShare));
  const breakerKind = classifyBreaker(iribarrenNumber, breakingShare);
  const totalHeightVarianceM2 = resolvedHeightVarianceM2 + unresolvedHeightVarianceM2;
  const totalSlopeVariance = resolvedSlopeVariance + unresolvedSlopeVariance;
  const totalEnergyJPerM2 = input.liquidDensityKgM3 * input.gravityMS2 * totalHeightVarianceM2;
  const localHsM = 4 * Math.sqrt(Math.max(0, totalHeightVarianceM2));

  return {
    lod,
    heightM,
    setupM,
    swashDepthM,
    horizontalEastM: evalNow.dispEastM * depthBreakingEnvelope,
    horizontalNorthM: evalNow.dispNorthM * depthBreakingEnvelope,
    slopeEast,
    slopeNorth,
    unresolvedSlopeVariance,
    resolvedSlopeVariance,
    totalSlopeVariance,
    unresolvedHeightVarianceM2,
    resolvedHeightVarianceM2,
    totalHeightVarianceM2,
    totalEnergyJPerM2,
    significantHeightM: localHsM,
    swellSignificantHeightM: swellHsM * depthBreakingEnvelope,
    peakWavelengthM,
    peakPeriodS,
    directionEast: Math.cos(primaryDirRad),
    directionNorth: Math.sin(primaryDirRad),
    foldJacobian: foldNow,
    breakingShare,
    breakerKind,
    iribarrenNumber,
    foamShare,
    freshFoamShare,
    bubblePlumeShare,
    shoreWetnessShare,
  };
}
