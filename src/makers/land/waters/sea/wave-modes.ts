import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { clamp, hash4, smooth } from '../../terrain/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import {
  curvatureSpectrumB,
  directionalSpread,
  dispersionOmegaRadS,
  type SwellTrain,
  type WaveShape,
  type WaveState,
} from '../light/spectrum';

export interface WaveMode {
  readonly kPerM: number;
  readonly shoalPhaseRad: number;
  readonly shoalKScale: number;
  readonly omegaRadS: number;
  readonly periodS: number;
  readonly ampM: number;
  readonly weight: number;
  readonly choppyScale: number;
  readonly cosDir: number;
  readonly sinDir: number;
  readonly modeId: number;
}

export interface CornerWaveEval {
  readonly heightM: number;
  readonly dispEastM: number;
  readonly dispNorthM: number;
  readonly slopeEast: number;
  readonly slopeNorth: number;
  readonly stretchEE: number;
  readonly stretchNN: number;
  readonly stretchEN: number;
}

const WAVENUMBER_BINS = 16;
const ANGLE_BINS = 12;

function unitRandom(a: number, b: number, c: number, seed: number): number {
  return hash4(a, b, c, seed) / 4294967296;
}

const turnsHeld = new Map<number, number>();
let turnsAt: Moment | undefined;
function turnsOf(periodS: number, at: Moment): number {
  if (at !== turnsAt || turnsHeld.size > 4096) { turnsHeld.clear(); turnsAt = at; }
  let held = turnsHeld.get(periodS);
  if (held === undefined) turnsHeld.set(periodS, held = phase(at, rate(periodS)));
  return held;
}

function evaluateCornerModes(
  cornerSeed: number,
  relX: number,
  relY: number,
  relZ: number,
  east: Vector3,
  north: Vector3,
  modes: readonly WaveMode[],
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
    const timeTurns = turnsOf(mode.periodS, at);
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

export function evaluate3DLatticeModes(
  worldPosM: Vector3,
  latticeSizeM: number,
  east: Vector3,
  north: Vector3,
  seed: number,
  modes: readonly WaveMode[],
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

export const latticeSizeM = (radiusM: number): number => clamp(Math.round(radiusM / 2048), 250, 4096);

export interface LocalMode {
  readonly eastPerM: number;
  readonly northPerM: number;
  readonly ampM: number;
  readonly phaseRad: number;
  readonly radPerS: number;
}

export function modesAt(worldPosM: Vector3, latticeM: number, east: Vector3, north: Vector3, seed: number,
  modes: readonly WaveMode[], at: Moment): LocalMode[] {
  return modes.map(mode => {
    const one = evaluate3DLatticeModes(worldPosM, latticeM, east, north, seed, [mode], at, false);
    const turned = evaluate3DLatticeModes(worldPosM, latticeM, east, north, seed,
      [{ ...mode, shoalPhaseRad: mode.shoalPhaseRad - Math.PI / 2 }], at, false);
    const ampM = Math.hypot(one.heightM, turned.heightM);
    return { eastPerM: mode.kPerM * mode.cosDir, northPerM: mode.kPerM * mode.sinDir,
      ampM: ampM * mode.shoalKScale, phaseRad: Math.atan2(turned.heightM, one.heightM), radPerS: mode.omegaRadS };
  });
}

export interface BuiltWaveModes {
  readonly modes: readonly WaveMode[];
  readonly resolvedHeightVarianceM2: number;
  readonly unresolvedHeightVarianceM2: number;
  readonly resolvedSlopeVariance: number;
  readonly unresolvedSlopeVariance: number;
}

const angleDiffRad = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// source: Snell refraction, waves of a depth less than their length turn toward the shore
const WIND_TURNS = 0.75, SWELL_TURNS = 0.85;
export const bentToShore = (directionRad: number, shoreRad: number, share: number) => directionRad + share * angleDiffRad(shoreRad, directionRad);

const swellShoaling = (kd: number) => kd < 2.2
  ? clamp(1 / Math.sqrt(Math.max(0.2, Math.tanh(kd) * (1 + (2 * kd) / Math.max(Math.sinh(2 * kd), 1e-5)))), 0.95, 1.8)
  : 1;

export function swellsOverBed(swells: readonly SwellTrain[], iceCoverShare: number, depthBreakingEnvelope: number, depthM: number, shoreRad: number, refractionBlend: number): SwellTrain[] {
  return swells.map(sw => ({ ...sw,
    significantHeightM: sw.significantHeightM * (1 - 0.55 * iceCoverShare) * depthBreakingEnvelope * swellShoaling(Math.min(2 * Math.PI / Math.max(sw.wavelengthM, 1) * depthM, 20)),
    directionRad: bentToShore(sw.directionRad, shoreRad, SWELL_TURNS * refractionBlend) }));
}

export const windOverBed = (windRad: number, shoreRad: number, refractionBlend: number) => bentToShore(windRad, shoreRad, WIND_TURNS * refractionBlend);

export function buildWaveModes(spec: {
  readonly seed: number;
  readonly deepState: WaveState;
  readonly localShape: WaveShape;
  readonly swells: readonly SwellTrain[];
  readonly kMin: number;
  readonly kMax: number;
  readonly calmSq: number;
  readonly envSq: number;
  readonly depthBreakingEnvelope: number;
  readonly iceCoverShare: number;
  readonly effectiveDepthM: number;
  readonly localDepthForSpectrumM: number;
  readonly beachSlope: number;
  readonly shoreUpEast: number;
  readonly shoreUpNorth: number;
  readonly shoreAngleRad: number;
  readonly windDirRad: number;
  readonly refractionBlend: number;
  readonly footprintM: number;
  readonly baseUnresolvedHeightVarM2: number;
  readonly baseUnresolvedSlopeVar: number;
}): BuiltWaveModes {
  const {
    deepState, localShape, swells, kMin, kMax, calmSq, envSq, depthBreakingEnvelope,
    iceCoverShare, effectiveDepthM, localDepthForSpectrumM, beachSlope,
    shoreUpEast, shoreUpNorth, shoreAngleRad, windDirRad, refractionBlend, footprintM,
  } = spec;

  const dLnK = Math.log(kMax / kMin) / WAVENUMBER_BINS;
  const dTheta = (2 * Math.PI) / ANGLE_BINS;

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

  const modes: WaveMode[] = [];
  let resolvedHeightVarianceM2 = 0;
  let unresolvedHeightVarianceM2 = spec.baseUnresolvedHeightVarM2;
  let resolvedSlopeVariance = 0;
  let unresolvedSlopeVariance = spec.baseUnresolvedSlopeVar;

  const refractedTargetWindDir = windOverBed(windDirRad, shoreAngleRad, refractionBlend);

  let totalStretchVar = 0;
  const addRay = (
    kPerM: number, azimuthRad: number, heightVarM2: number, slopeVar: number,
    resWeight: number, omegaRadS: number, periodS: number, modeId: number,
  ) => {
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
    modes.push({
      kPerM, shoalPhaseRad, shoalKScale, omegaRadS, periodS, ampM,
      weight: resWeight, choppyScale: 1, cosDir, sinDir, modeId,
    });
  };

  for (let ik = 0; ik < WAVENUMBER_BINS; ik++) {
    const k = kMin * Math.exp((ik + 0.5) * dLnK);
    const wavelengthM = (2 * Math.PI) / k;
    const bVal = curvatureSpectrumB(localShape, k) * calmSq;
    if (bVal <= 1e-14) continue;

    const kd = Math.min(k * localDepthForSpectrumM, 20);
    const shoaling = kd < 2.2
      ? clamp(1 / Math.sqrt(Math.max(0.22, Math.tanh(kd) * (1 + (2 * kd) / Math.max(Math.sinh(2 * kd), 1e-5)))), 0.9, 1.65)
      : 1;
    const resWeight = smooth(1.2, 3.2, wavelengthM / footprintM);
    if (resWeight === 0) {
      const slopeVariance = bVal * dLnK * envSq;
      unresolvedSlopeVariance += slopeVariance;
      unresolvedHeightVarianceM2 += slopeVariance / (k * k) * shoaling * shoaling;
      continue;
    }

    const rotation = unitRandom(ik, WAVENUMBER_BINS, ANGLE_BINS, spec.seed);
    let dirNorm = 0;
    const dirSamples: number[] = [];
    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const az = (ia + rotation) * dTheta;
      const relAngle = angleDiffRad(az, refractedTargetWindDir);
      const sVal = directionalSpread(localShape, k, relAngle) * dTheta;
      dirSamples.push(sVal);
      dirNorm += sVal;
    }
    const scaleNorm = dirNorm > 1e-9 ? 1 / dirNorm : 0;

    const omega0 = dispersionOmegaRadS(deepState, k);
    const periodS0 = omega0 > 1e-6 ? (2 * Math.PI) / omega0 : 1e6;

    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const fracAngle = dirSamples[ia]! * scaleNorm;
      const modeSlopeVar = bVal * dLnK * fracAngle * envSq;
      const modeHeightVar = (modeSlopeVar / (k * k)) * shoaling * shoaling;
      addRay(k, (ia + rotation) * dTheta, modeHeightVar, modeSlopeVar, resWeight, omega0, periodS0, ik * 32 + ia + 1);
    }
  }

  for (let sIdx = 0; sIdx < swells.length; sIdx++) {
    const sw = swells[sIdx]!;
    const dampedHs = sw.significantHeightM * (1 - 0.55 * iceCoverShare) * depthBreakingEnvelope;
    if (dampedHs <= 1e-4) continue;
    const kSw = (2 * Math.PI) / Math.max(sw.wavelengthM, 1);
    const kd = Math.min(kSw * localDepthForSpectrumM, 20);
    const shoaling = swellShoaling(kd);
    const resWeight = smooth(1.2, 3.2, sw.wavelengthM / footprintM);
    const targetSwDir = bentToShore(sw.directionRad, shoreAngleRad, SWELL_TURNS * refractionBlend);
    const spreadWidth = Math.max(sw.directionalSpreadRad, 0.28);

    const rotation = unitRandom(sIdx + WAVENUMBER_BINS, WAVENUMBER_BINS, ANGLE_BINS, spec.seed);
    let swNorm = 0;
    const swWeights: number[] = [];
    for (let ia = 0; ia < ANGLE_BINS; ia++) {
      const az = (ia + rotation) * dTheta;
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
      addRay(kSw, (ia + rotation) * dTheta, modeHeightVar, modeSlopeVar, resWeight, omegaSw, periodSw, 800 + sIdx * 32 + ia);
    }
  }

  // source: src/makers/land/sea/rust/src/tiles.rs Sea::steady rms stretch cap at 0.17 so crests sharpen without self-crossing
  const choppyCap = Math.min(1, 0.17 / Math.max(Math.sqrt(totalStretchVar), 1e-4));
  const scaledModes = modes.map(m => {
    const kd = Math.min(m.kPerM * localDepthForSpectrumM, 20);
    const shortDamp = 1 - 0.55 * smooth(1.5, 14, m.kPerM);
    return { ...m, choppyScale: (choppyCap * shortDamp) / Math.max(Math.tanh(kd), 0.25) };
  });

  return {
    modes: scaledModes,
    resolvedHeightVarianceM2,
    unresolvedHeightVarianceM2,
    resolvedSlopeVariance,
    unresolvedSlopeVariance,
  };
}
