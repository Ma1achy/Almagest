import type { Millimetres } from '../../../../core/units';
import { glassIndexAtNm, type LensSurface } from './prescription';

export interface ParaxialSummary {
  readonly effectiveFocalLengthMm: Millimetres;
  readonly backFocalDistanceMm: Millimetres;
  readonly sensorZMm: Millimetres;
  readonly stopIndex: number;
  readonly stopZMm: Millimetres;
  readonly stopClearRadiusMm: Millimetres;
  readonly entrancePupilZMm: Millimetres;
  readonly entrancePupilDiameterMm: Millimetres;
  readonly exitPupilZMm: Millimetres;
  readonly exitPupilDiameterMm: Millimetres;
  readonly stopToEntranceMag: number;
  readonly stopToExitMag: number;
  readonly pupilMagnification: number;
  readonly wideOpenFNumber: number;
  readonly obstructionRatio: number;
  readonly surfaceZMm: readonly Millimetres[];
}

export function surfaceVertexPositionsMm(surfaces: readonly LensSurface[]): number[] {
  const zPos: number[] = [];
  let z = 0;
  for (let i = 0; i < surfaces.length; i++) {
    zPos.push(z);
    z += surfaces[i]!.thicknessMm;
  }
  return zPos;
}

export function refractiveIndicesBeforeAfter(
  surfaces: readonly LensSurface[],
  wavelengthNm: number,
): { readonly before: number[]; readonly after: number[]; readonly signedBefore: number[]; readonly signedAfter: number[] } {
  const n = surfaces.length;
  const before = new Array<number>(n);
  const after = new Array<number>(n);
  const signedBefore = new Array<number>(n);
  const signedAfter = new Array<number>(n);
  let medium = 1.0;
  let dir = 1;
  for (let i = 0; i < n; i++) {
    const s = surfaces[i]!;
    before[i] = medium;
    signedBefore[i] = dir * medium;
    if (s.isStop) {
      after[i] = medium;
      signedAfter[i] = dir * medium;
    } else if (s.isMirror) {
      dir = -dir;
      after[i] = medium;
      signedAfter[i] = dir * medium;
    } else {
      medium = glassIndexAtNm(s.glassIndex, s.abbeNumber, wavelengthNm);
      after[i] = medium;
      signedAfter[i] = dir * medium;
    }
  }
  return { before, after, signedBefore, signedAfter };
}

function paraxialRefractOrReflect(
  y: number,
  u: number,
  radiusMm: number,
  nSignedBefore: number,
  nSignedAfter: number,
): number {
  const curvature = Number.isFinite(radiusMm) && Math.abs(radiusMm) > 1e-6 ? 1 / radiusMm : 0;
  return (nSignedBefore * u + y * (nSignedBefore - nSignedAfter) * curvature) / nSignedAfter;
}

function findStopIndex(surfaces: readonly LensSurface[]): number {
  const explicit = surfaces.findIndex(s => s.isStop);
  if (explicit >= 0) return explicit;
  let bestIdx = 0;
  let bestSemi = Infinity;
  for (let i = 0; i < surfaces.length; i++) {
    if (surfaces[i]!.semiDiameterMm < bestSemi) {
      bestSemi = surfaces[i]!.semiDiameterMm;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// source: Smith, Modern Optical Engineering, ch. 2 (paraxial y-nu marginal and pupil ray trace)
export function traceParaxialLens(surfaces: readonly LensSurface[], wavelengthNm = 587.56): ParaxialSummary {
  const count = surfaces.length;
  if (count === 0) {
    return {
      effectiveFocalLengthMm: 50,
      backFocalDistanceMm: 50,
      sensorZMm: 50,
      stopIndex: 0,
      stopZMm: 0,
      stopClearRadiusMm: 10,
      entrancePupilZMm: 0,
      entrancePupilDiameterMm: 20,
      exitPupilZMm: 0,
      exitPupilDiameterMm: 20,
      stopToEntranceMag: 1,
      stopToExitMag: 1,
      pupilMagnification: 1,
      wideOpenFNumber: 2.5,
      obstructionRatio: 0,
      surfaceZMm: [],
    };
  }

  const zPos = surfaceVertexPositionsMm(surfaces);
  const { signedBefore, signedAfter } = refractiveIndicesBeforeAfter(surfaces, wavelengthNm);
  const stopIndex = findStopIndex(surfaces);

  const { y, u, marginalY } = marginalRay(surfaces, signedBefore, signedAfter, 1, 0);

  const finalDir = Math.sign(signedAfter[count - 1]!) || 1;
  const eflMm = Math.abs(u) > 1e-12 ? -finalDir / u : 1e6;
  const bfdMm = Math.abs(u) > 1e-12 ? -y / u : surfaces[count - 1]!.thicknessMm;
  const sensorZMm = zPos[count - 1]! + surfaces[count - 1]!.thicknessMm;

  let maxLimitingRadiusMm = Infinity;
  let maxObstructionRatio = 0;
  for (let i = 0; i < count; i++) {
    const s = surfaces[i]!;
    const yRatio = Math.abs(marginalY[i]!);
    if (yRatio > 1e-9) {
      const enpLimit = s.semiDiameterMm / yRatio;
      if (enpLimit < maxLimitingRadiusMm) maxLimitingRadiusMm = enpLimit;
    }
  }
  const stopClearRadiusMm = surfaces[stopIndex]!.semiDiameterMm;
  const stopY = Math.max(1e-9, Math.abs(marginalY[stopIndex]!));
  const stopEnpRadiusMm = stopClearRadiusMm / stopY;
  const entrancePupilRadiusMm = Math.min(stopEnpRadiusMm, maxLimitingRadiusMm);

  for (let i = 0; i < count; i++) {
    const inner = surfaces[i]!.innerSemiDiameterMm ?? 0;
    if (inner > 0) {
      const beamRadiusAtI = Math.abs(marginalY[i]!) * entrancePupilRadiusMm;
      if (beamRadiusAtI > 1e-9) {
        maxObstructionRatio = Math.max(maxObstructionRatio, inner / beamRadiusAtI);
      }
    }
  }

  let yFront = 0.0;
  let uFront = 1.0;
  for (let i = stopIndex - 1; i >= 0; i--) {
    yFront -= surfaces[i]!.thicknessMm * uFront;
    const s = surfaces[i]!;
    if (!s.isStop) {
      uFront = paraxialRefractOrReflect(yFront, uFront, s.radiusMm, signedAfter[i]!, signedBefore[i]!);
    }
  }
  const entrancePupilZMm = Math.abs(uFront) > 1e-12 ? zPos[0]! - yFront / uFront : zPos[stopIndex]!;
  const stopToEntranceMag = 1 / Math.max(1e-9, Math.abs(marginalY[stopIndex]!));

  let yRear = 0.0;
  let uRear = 1.0;
  for (let i = stopIndex; i < count; i++) {
    const s = surfaces[i]!;
    if (i > stopIndex && !s.isStop) {
      uRear = paraxialRefractOrReflect(yRear, uRear, s.radiusMm, signedBefore[i]!, signedAfter[i]!);
    }
    if (i < count - 1) {
      yRear += s.thicknessMm * uRear;
    }
  }
  const exitPupilZMm = Math.abs(uRear) > 1e-12 ? zPos[count - 1]! - yRear / uRear : zPos[stopIndex]!;
  const nAtStop = Math.abs(signedAfter[stopIndex]!);
  const nFinal = Math.abs(signedAfter[count - 1]!);
  const stopToExitMag = Math.abs(uRear) > 1e-12 ? (nAtStop / nFinal) / Math.abs(uRear) : 1;
  const exitPupilRadiusMm = stopClearRadiusMm * stopToExitMag;
  const pupilMagnification = exitPupilRadiusMm / Math.max(1e-9, stopEnpRadiusMm);
  const wideOpenFNumber = Math.abs(eflMm) / Math.max(1e-9, 2 * entrancePupilRadiusMm);

  return {
    effectiveFocalLengthMm: Math.abs(eflMm),
    backFocalDistanceMm: bfdMm,
    sensorZMm,
    stopIndex,
    stopZMm: zPos[stopIndex]!,
    stopClearRadiusMm,
    entrancePupilZMm,
    entrancePupilDiameterMm: 2 * entrancePupilRadiusMm,
    exitPupilZMm,
    exitPupilDiameterMm: 2 * exitPupilRadiusMm,
    stopToEntranceMag,
    stopToExitMag,
    pupilMagnification,
    wideOpenFNumber,
    obstructionRatio: Math.min(0.85, maxObstructionRatio),
    surfaceZMm: zPos,
  };
}

export function stopRadiusForFNumberMm(paraxial: ParaxialSummary, fNumber: number): Millimetres {
  const targetEnpRadius = paraxial.effectiveFocalLengthMm / Math.max(0.5, 2 * fNumber);
  return Math.min(paraxial.stopClearRadiusMm, targetEnpRadius / Math.max(1e-6, paraxial.stopToEntranceMag));
}

export function lensBreathingFromParaxial(paraxial: ParaxialSummary): number {
  return Math.max(0.1, Math.min(2.5, 1 / Math.max(0.35, paraxial.pupilMagnification)));
}

// source: Smith, Modern Optical Engineering, ch. 2. Launch unit height at the entrance pupil with slope 1/object distance.
export function focusedSensorZMm(
  surfaces: readonly LensSurface[],
  paraxial: ParaxialSummary,
  focusDistanceM: number,
): Millimetres {
  const { signedBefore, signedAfter } = refractiveIndicesBeforeAfter(surfaces, 587.56);
  const slope = 1e-3 / focusDistanceM;
  const heightMm = 1 - paraxial.entrancePupilZMm * slope;
  const { y, u } = marginalRay(surfaces, signedBefore, signedAfter, heightMm, slope);
  return paraxial.surfaceZMm[surfaces.length - 1]! - y / u;
}

// source: Smith, Modern Optical Engineering, ch. 2 (paraxial y-nu marginal ray trace)
function marginalRay(
  surfaces: readonly LensSurface[],
  signedBefore: readonly number[],
  signedAfter: readonly number[],
  y: number,
  u: number,
) {
  const count = surfaces.length;
  const marginalY = new Array<number>(count);
  for (let i = 0; i < count; i++) {
    marginalY[i] = y;
    const s = surfaces[i]!;
    if (!s.isStop) {
      u = paraxialRefractOrReflect(y, u, s.radiusMm, signedBefore[i]!, signedAfter[i]!);
    }
    if (i < count - 1) {
      y += s.thicknessMm * u;
    }
  }

  return { y, u, marginalY };
}
