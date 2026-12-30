import * as det from '../../../core/math/det';
import { add, clamp, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import { lobe } from '../../../core/physics/orbits/roche';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type {
  FigureSolution,
  ShapeSpec,
  StrangeFault,
  StrangeWorldRecord,
  SurfaceSpotReading,
  WalkProof,
  WalkStep,
} from './record';

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

// source: Murray & Dermott 1999 Solar System Dynamics eq. 4.101, Darwin-Radau Love number h = 5 / (1 + lambda^2)
export function darwinRadauLoveH(momentOfInertiaFactor: number): number {
  const lambda = 2.5 * (1 - 1.5 * clamp(momentOfInertiaFactor, 0.05, 0.42));
  return 5 / (1 + lambda * lambda);
}

// source: Lineweaver & Norman 2010 potato-radius fluidity factor from central pressure vs yield strength
function fluidityShare(spec: ShapeSpec): number {
  const centralPressurePa = (3 * gravityM3KgS2 * spec.massKg * spec.massKg) /
    (8 * Math.PI * det.whole(spec.meanRadiusM, 4));
  if (spec.yieldStrengthPa <= 0) return 1;
  return 1 / (1 + det.whole(spec.yieldStrengthPa / Math.max(1, centralPressurePa), 2));
}

// source: Murray & Dermott 1999 secs. 4.6 & 4.11: synchronous triaxial figure a = R(1 + 7 q_t h / 6), b = R(1 - q_t h / 3), c = R(1 - 5 q_t h / 6); oblate Darwin-Radau f = 5 q_r / (2 (1 + lambda^2))
export function solveFigure(spec: ShapeSpec): FigureSolution {
  const meanRadiusM = spec.meanRadiusM;
  const loveNumberH = darwinRadauLoveH(spec.momentOfInertiaFactor);
  const fluid = fluidityShare(spec);
  const absSpinS = Math.abs(spec.spinPeriodS);
  const omega = absSpinS > 0 && Number.isFinite(absSpinS) ? (2 * Math.PI) / absSpinS : 0;
  const rotationalQ = (omega * omega * det.whole(meanRadiusM, 3)) / (gravityM3KgS2 * spec.massKg);
  const tidalQ = spec.companionMassKg > 0 && spec.companionDistanceM > meanRadiusM
    ? (spec.companionMassKg / spec.massKg) * det.whole(meanRadiusM / spec.companionDistanceM, 3)
    : 0;

  switch (spec.kind) {
    case 'sphere':
      return {
        kind: 'sphere',
        meanRadiusM,
        axisXM: meanRadiusM,
        axisYM: meanRadiusM,
        axisZM: meanRadiusM,
        flattening: 0,
        loveNumberH,
        rotationalQ,
        tidalQ,
        lobeSeparationM: 0,
        secondLobeRadiusM: 0,
        neckRadiusM: 0,
        sharesEnvelope: false,
      };
    case 'oblate': {
      let flattening = 0;
      let rotQ = rotationalQ;
      const denom = 2 * (1 + det.whole(2.5 * (1 - 1.5 * clamp(spec.momentOfInertiaFactor, 0.05, 0.42)), 2));
      for (let i = 0; i < 6; i++) {
        const eqR = meanRadiusM / det.cbrt(Math.max(0.2, 1 - flattening));
        rotQ = (omega * omega * det.whole(eqR, 3)) / (gravityM3KgS2 * spec.massKg);
        flattening = clamp((5 * rotQ / denom) * fluid, 0, 0.46);
      }
      const axisXM = meanRadiusM / det.cbrt(Math.max(0.2, 1 - flattening));
      const axisZM = axisXM * (1 - flattening);
      return {
        kind: 'oblate',
        meanRadiusM,
        axisXM,
        axisYM: axisXM,
        axisZM,
        flattening,
        loveNumberH,
        rotationalQ: rotQ,
        tidalQ,
        lobeSeparationM: 0,
        secondLobeRadiusM: 0,
        neckRadiusM: 0,
        sharesEnvelope: false,
      };
    }
    case 'tidal-egg': {
      const tideTerm = clamp(tidalQ * loveNumberH * fluid, 0, 0.34);
      const rotTerm = clamp(rotationalQ * loveNumberH * fluid, 0, 0.34);
      const rawA = 1 + tideTerm + rotTerm / 6;
      const rawB = Math.max(0.55, 1 - tideTerm / 2 + rotTerm / 6);
      const rawC = Math.max(0.48, 1 - tideTerm / 2 - rotTerm / 3);
      const volumeScale = 1 / det.cbrt(rawA * rawB * rawC);
      const axisXM = meanRadiusM * rawA * volumeScale;
      const axisYM = meanRadiusM * rawB * volumeScale;
      const axisZM = meanRadiusM * rawC * volumeScale;
      return {
        kind: 'tidal-egg',
        meanRadiusM,
        axisXM,
        axisYM,
        axisZM,
        flattening: 1 - axisZM / axisXM,
        loveNumberH,
        rotationalQ,
        tidalQ,
        lobeSeparationM: 0,
        secondLobeRadiusM: 0,
        neckRadiusM: 0,
        sharesEnvelope: false,
      };
    }
    case 'contact-binary': {
      const secondR = spec.secondLobeRadiusM > 0 ? spec.secondLobeRadiusM : meanRadiusM * 0.82;
      const sep = spec.lobeSeparationM > 0 ? spec.lobeSeparationM : (meanRadiusM + secondR) * 0.94;
      const massRatio = spec.companionMassKg > 0 ? spec.companionMassKg / spec.massKg : det.whole(secondR / meanRadiusM, 3);
      const rocheLobeM = sep * lobe(1 / Math.max(0.05, massRatio));
      const neckRadiusM = Math.max(0.28 * Math.min(meanRadiusM, secondR), (meanRadiusM + secondR - sep) * 1.9);
      const axisXM = Math.max(rocheLobeM, 0.5 * sep + 0.5 * Math.max(meanRadiusM, secondR));
      const axisYM = meanRadiusM * 0.96;
      const axisZM = meanRadiusM * 0.88;
      return {
        kind: 'contact-binary',
        meanRadiusM,
        axisXM,
        axisYM,
        axisZM,
        flattening: 1 - axisZM / axisXM,
        loveNumberH,
        rotationalQ,
        tidalQ,
        lobeSeparationM: sep,
        secondLobeRadiusM: secondR,
        neckRadiusM,
        sharesEnvelope: sep <= (meanRadiusM + secondR) * 1.15,
      };
    }
    default:
      return unhandled(spec.kind);
  }
}

export function figureBoundsM({ axisXM, axisYM, axisZM, meanRadiusM, lobeSeparationM, secondLobeRadiusM }: FigureSolution) {
  if (!lobeSeparationM) return { low: Math.min(axisXM, axisYM, axisZM), high: Math.max(axisXM, axisYM, axisZM) };
  return { low: Math.min(meanRadiusM, secondLobeRadiusM) * 0.25, high: lobeSeparationM + Math.max(meanRadiusM, secondLobeRadiusM) * 1.2 };
}

export function surfaceRadiusAlong(figure: FigureSolution, direction: Readonly<Vector3>): Result<number, StrangeFault> {
  const length = len(direction);
  if (!(length > 0 && Number.isFinite(length))) {
    return failed({ kind: 'invalid-direction', direction: [direction[0], direction[1], direction[2]] });
  }
  const u = unit(direction, length);
  if (figure.kind === 'contact-binary') {
    const r1 = figure.meanRadiusM;
    const r2 = figure.secondLobeRadiusM;
    const sep = figure.lobeSeparationM;
    const c1 = -sep * (r2 * r2 * r2) / (r1 * r1 * r1 + r2 * r2 * r2);
    const c2 = sep + c1;
    const evalSdf = (dist: number) => {
      const px = u[0] * dist;
      const py = u[1] * dist;
      const pz = u[2] * dist * (figure.axisYM / Math.max(1, figure.axisZM));
      const d1 = det.hypot(px - c1, py, pz) - r1;
      const d2 = det.hypot(px - c2, py, pz) - r2;
      const k = figure.neckRadiusM * 0.85;
      const h = clamp(0.5 + 0.5 * (d2 - d1) / Math.max(1, k), 0, 1);
      return d2 * (1 - h) + d1 * h - k * h * (1 - h);
    };
    let { low, high } = figureBoundsM(figure);
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (low + high);
      if (evalSdf(mid) < 0) low = mid;
      else high = mid;
    }
    return succeeded(0.5 * (low + high));
  }
  const qx = u[0] / figure.axisXM;
  const qy = u[1] / figure.axisYM;
  const qz = u[2] / figure.axisZM;
  const denom = Math.sqrt(qx * qx + qy * qy + qz * qz);
  return succeeded(denom > 0 ? 1 / denom : figure.meanRadiusM);
}

function contactLobes(spec: ShapeSpec, figure: FigureSolution): {
  readonly r1: number;
  readonly r2: number;
  readonly sep: number;
  readonly m2: number;
  readonly x1: number;
  readonly x2: number;
} {
  const r1 = figure.meanRadiusM;
  const r2 = figure.secondLobeRadiusM;
  const sep = figure.lobeSeparationM;
  const m2 = spec.companionMassKg > 0 ? spec.companionMassKg : spec.massKg * det.whole(r2 / r1, 3);
  const total = spec.massKg + m2;
  return { r1, r2, sep, m2, x1: -sep * (m2 / total), x2: sep * (spec.massKg / total) };
}

// source: Murray & Dermott 1999 eqs. 4.101-4.102: fluid + solid potential with rotational J2 = k2*q_r/3 and tidal Love k2 = h2 - 1
export function effectivePotentialM2S2(
  spec: ShapeSpec,
  figure: FigureSolution,
  pointM: Readonly<Vector3>,
): number {
  const r = Math.max(1, len(pointM));
  const absSpinS = Math.abs(spec.spinPeriodS);
  const omega = absSpinS > 0 && Number.isFinite(absSpinS) ? (2 * Math.PI) / absSpinS : 0;
  const k2 = Math.max(0, figure.loveNumberH - 1);
  const qMean = (omega * omega * det.whole(figure.meanRadiusM, 3)) / (gravityM3KgS2 * spec.massKg);
  const j2 = Math.min(0.08, (k2 * qMean) / 3);
  const xRatio = pointM[0] / r;
  const zRatio = pointM[2] / r;
  let phi = -(gravityM3KgS2 * spec.massKg) / r;
  if (figure.kind === 'contact-binary') {
    const lobes = contactLobes(spec, figure);
    const d1 = Math.max(lobes.r1 * 0.2, det.hypot(pointM[0] - lobes.x1, pointM[1], pointM[2]));
    const d2 = Math.max(lobes.r2 * 0.2, det.hypot(pointM[0] - lobes.x2, pointM[1], pointM[2]));
    phi = -(gravityM3KgS2 * spec.massKg) / d1 - (gravityM3KgS2 * lobes.m2) / d2;
  } else {
    phi += (gravityM3KgS2 * spec.massKg * j2 * figure.meanRadiusM * figure.meanRadiusM * (1.5 * zRatio * zRatio - 0.5)) /
      det.whole(r, 3);
    if (spec.companionMassKg > 0 && spec.companionDistanceM > r) {
      const p2Tide = 1.5 * xRatio * xRatio - 0.5;
      const directTide = -(gravityM3KgS2 * spec.companionMassKg * r * r * p2Tide) / det.whole(spec.companionDistanceM, 3);
      const selfTide = -(k2 * gravityM3KgS2 * spec.companionMassKg * det.whole(figure.meanRadiusM, 5) * p2Tide) /
        (det.whole(spec.companionDistanceM, 3) * det.whole(r, 3));
      phi += directTide + selfTide;
    }
  }
  phi += -0.5 * omega * omega * (pointM[0] * pointM[0] + pointM[1] * pointM[1]);
  return phi;
}

export function effectiveGravityVecMS2(
  spec: ShapeSpec,
  figure: FigureSolution,
  pointM: Readonly<Vector3>,
): Vector3 {
  const stepM = Math.max(1, figure.meanRadiusM * 1e-5);
  const dPhiDx = (effectivePotentialM2S2(spec, figure, [pointM[0] + stepM, pointM[1], pointM[2]]) -
    effectivePotentialM2S2(spec, figure, [pointM[0] - stepM, pointM[1], pointM[2]])) / (2 * stepM);
  const dPhiDy = (effectivePotentialM2S2(spec, figure, [pointM[0], pointM[1] + stepM, pointM[2]]) -
    effectivePotentialM2S2(spec, figure, [pointM[0], pointM[1] - stepM, pointM[2]])) / (2 * stepM);
  const dPhiDz = (effectivePotentialM2S2(spec, figure, [pointM[0], pointM[1], pointM[2] + stepM]) -
    effectivePotentialM2S2(spec, figure, [pointM[0], pointM[1], pointM[2] - stepM])) / (2 * stepM);
  return [-dPhiDx, -dPhiDy, -dPhiDz];
}

export function geometricNormalAt(figure: FigureSolution, direction: Readonly<Vector3>): Result<Vector3, StrangeFault> {
  const length = len(direction);
  if (!(length > 0 && Number.isFinite(length))) {
    return failed({ kind: 'invalid-direction', direction: [direction[0], direction[1], direction[2]] });
  }
  const u = unit(direction, length);
  if (figure.kind !== 'contact-binary') {
    const nx = u[0] / (figure.axisXM * figure.axisXM);
    const ny = u[1] / (figure.axisYM * figure.axisYM);
    const nz = u[2] / (figure.axisZM * figure.axisZM);
    return succeeded(unit([nx, ny, nz]));
  }
  const eps = 1e-4;
  const refAxis: Vector3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const east = unit([refAxis[1] * u[2] - refAxis[2] * u[1], refAxis[2] * u[0] - refAxis[0] * u[2], refAxis[0] * u[1] - refAxis[1] * u[0]]);
  const north: Vector3 = [u[1] * east[2] - u[2] * east[1], u[2] * east[0] - u[0] * east[2], u[0] * east[1] - u[1] * east[0]];
  const r0 = surfaceRadiusAlong(figure, u);
  const re = surfaceRadiusAlong(figure, unit(add(u, east, eps)));
  const rn = surfaceRadiusAlong(figure, unit(add(u, north, eps)));
  if (!r0.ok) return r0;
  if (!re.ok) return re;
  if (!rn.ok) return rn;
  const p0 = scale(u, r0.value);
  const pe = scale(unit(add(u, east, eps)), re.value);
  const pn = scale(unit(add(u, north, eps)), rn.value);
  const t1 = sub(pe, p0);
  const t2 = sub(pn, p0);
  const normal = unit([t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]]);
  return succeeded(dot(normal, u) < 0 ? scale(normal, -1) : normal);
}

// source: molar mass weighted mean of dry atmosphere gases in kg/mol (IUPAC standard atomic weights)
export function meanMolarMassKgMol(record: StrangeWorldRecord): number {
  const weights: Readonly<Record<string, number>> = {
    n2: 0.028014, o2: 0.031999, co2: 0.04401, ch4: 0.016043, nh3: 0.017031,
    h2: 0.002016, he: 0.004003, h2o: 0.018015, so2: 0.064066, sio: 0.044085, co: 0.02801,
  };
  let sum = 0;
  let share = 0;
  for (const [gas, value] of Object.entries(record.atmosphere.gases)) {
    if (value && value > 0) {
      sum += (weights[gas] ?? 0.029) * value;
      share += value;
    }
  }
  return share > 0 ? sum / share : 0.02897;
}

function referenceEquipotentialM2S2(spec: ShapeSpec, figure: FigureSolution): number {
  if (figure.kind === 'contact-binary') {
    const { r1, r2, sep, x1, x2 } = contactLobes(spec, figure);
    let phiL1 = -Infinity;
    for (let i = 1; i < 40; i++) {
      const x = x1 + 0.25 * r1 + ((x2 - 0.25 * r2) - (x1 + 0.25 * r1)) * (i / 40);
      phiL1 = Math.max(phiL1, effectivePotentialM2S2(spec, figure, [x, 0, 0]));
    }
    let phiL2 = -Infinity;
    for (let i = 1; i <= 40; i++) {
      const x = x2 + 0.4 * r2 + sep * 1.4 * (i / 40);
      phiL2 = Math.max(phiL2, effectivePotentialM2S2(spec, figure, [x, 0, 0]));
    }
    return phiL1 + 0.36 * Math.max(0, phiL2 - phiL1);
  }
  return effectivePotentialM2S2(spec, figure, [0, 0, figure.axisZM]);
}

// source: hydrostatic equipotential root Phi(r * u) = Phi_ref solved along ray u inside centrifugal/Roche ridge
function equipotentialRadiusAlong(
  spec: ShapeSpec,
  figure: FigureSolution,
  u: Readonly<Vector3>,
  refPhi: number,
  fallbackM: number,
): number {
  if (figure.kind === 'sphere') return figure.meanRadiusM;
  if (figure.kind === 'contact-binary') {
    const { r1, r2, sep, x1, x2 } = contactLobes(spec, figure);
    const farLobeProj = Math.max(0, Math.max(u[0] * x1, u[0] * x2));
    const rStart = 0.05 * Math.min(r1, r2);
    const rMaxBound = sep * 1.55;
    const samples = 72;
    let prevR = rStart;
    let prevPhi = effectivePotentialM2S2(spec, figure, scale(u, prevR));
    let foundLo = -1;
    let foundHi = -1;
    for (let i = 1; i <= samples; i++) {
      const r = rStart + (rMaxBound - rStart) * (i / samples);
      const phi = effectivePotentialM2S2(spec, figure, scale(u, r));
      if (prevPhi <= refPhi && phi >= refPhi) {
        foundLo = prevR;
        foundHi = r;
      }
      if (phi < prevPhi && r > farLobeProj + 0.45 * Math.min(r1, r2)) break;
      prevR = r;
      prevPhi = phi;
    }
    if (foundLo >= 0) {
      let lo = foundLo;
      let hi = foundHi;
      for (let k = 0; k < 32; k++) {
        const mid = 0.5 * (lo + hi);
        if (effectivePotentialM2S2(spec, figure, scale(u, mid)) < refPhi) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
    return fallbackM;
  }
  const rStart = figure.axisZM * 0.86;
  const rMaxBound = figure.axisXM * 1.45;
  const samples = 48;
  let prevR = rStart;
  let prevPhi = effectivePotentialM2S2(spec, figure, scale(u, prevR));
  let peakR = prevR;
  let peakPhi = prevPhi;
  for (let i = 1; i <= samples; i++) {
    const r = rStart + (rMaxBound - rStart) * (i / samples);
    const phi = effectivePotentialM2S2(spec, figure, scale(u, r));
    if (phi > peakPhi) {
      peakPhi = phi;
      peakR = r;
    }
    if (prevPhi <= refPhi && phi >= refPhi) {
      let lo = prevR;
      let hi = r;
      for (let k = 0; k < 32; k++) {
        const mid = 0.5 * (lo + hi);
        if (effectivePotentialM2S2(spec, figure, scale(u, mid)) < refPhi) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
    if (phi < prevPhi && r > figure.axisZM) break;
    prevR = r;
    prevPhi = phi;
  }
  return peakPhi > -Infinity ? Math.min(fallbackM, peakR) : fallbackM;
}

// source: Melosh 2011 Planetary Surface Processes eq. 2.18 (lithospheric support height h_max = sigma_y / (rho * g))
function crustalRadiusAlong(
  record: StrangeWorldRecord,
  figure: FigureSolution,
  u: Readonly<Vector3>,
  refPhi: number,
  geomRadiusM: number,
): number {
  if (figure.kind === 'sphere') return geomRadiusM;
  const fluidM = equipotentialRadiusAlong(record.shape, figure, u, refPhi, geomRadiusM);
  const volume = (4 / 3) * Math.PI * det.whole(figure.meanRadiusM, 3);
  const densityKgM3 = Math.max(800, record.shape.massKg / Math.max(1, volume));
  const meanGravity = Math.max(0.1, (gravityM3KgS2 * record.shape.massKg) / (figure.meanRadiusM * figure.meanRadiusM));
  const supportM = clamp(record.shape.yieldStrengthPa / (densityKgM3 * meanGravity), 300, Math.min(6000, Math.max(600, record.surface.reliefM)));
  const departureM = supportM * Math.tanh((geomRadiusM - fluidM) / Math.max(1, 3 * supportM));
  return fluidM + departureM;
}

export function sampleShapeSpot(
  record: StrangeWorldRecord,
  direction: Readonly<Vector3>,
  figure: FigureSolution = solveFigure(record.shape),
): Result<SurfaceSpotReading, StrangeFault> {
  const geomRadius = surfaceRadiusAlong(figure, direction);
  if (!geomRadius.ok) return geomRadius;
  const u = unit(direction);
  const refPotential = referenceEquipotentialM2S2(record.shape, figure);
  const radiusM = crustalRadiusAlong(record, figure, u, refPotential, geomRadius.value);
  const positionM = scale(u, radiusM);

  const eps = 1e-4;
  const refAxis: Vector3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const east = unit([refAxis[1] * u[2] - refAxis[2] * u[1], refAxis[2] * u[0] - refAxis[0] * u[2], refAxis[0] * u[1] - refAxis[1] * u[0]]);
  const north: Vector3 = [u[1] * east[2] - u[2] * east[1], u[2] * east[0] - u[0] * east[2], u[0] * east[1] - u[1] * east[0]];
  const ue = unit(add(u, east, eps));
  const un = unit(add(u, north, eps));
  const gRe = surfaceRadiusAlong(figure, ue);
  const gRn = surfaceRadiusAlong(figure, un);
  if (!gRe.ok) return gRe;
  if (!gRn.ok) return gRn;
  const pe = scale(ue, crustalRadiusAlong(record, figure, ue, refPotential, gRe.value));
  const pn = scale(un, crustalRadiusAlong(record, figure, un, refPotential, gRn.value));
  const t1 = sub(pe, positionM);
  const t2 = sub(pn, positionM);
  const rawNormal = unit([t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]]);
  const geometricNormal = dot(rawNormal, u) < 0 ? scale(rawNormal, -1) : rawNormal;

  const gravityVec = effectiveGravityVecMS2(record.shape, figure, positionM);
  const effectiveGravityMS2 = Math.max(0.05, len(gravityVec));
  const plumbUp = scale(unit(gravityVec, effectiveGravityMS2), -1);
  const plumbTiltDeg = det.acos(clamp(dot(geometricNormal, plumbUp), -1, 1)) * RAD_TO_DEG;

  const potentialM2S2 = effectivePotentialM2S2(record.shape, figure, positionM);
  const seaDatumPhi = refPotential - record.surface.seaLevelM * effectiveGravityMS2;
  const seaLevelOffsetM = (potentialM2S2 - seaDatumPhi) / effectiveGravityMS2;
  const underSea = record.surface.solvent !== 'none' && record.surface.seaCover > 0 && seaLevelOffsetM < 0;

  const molarKg = meanMolarMassKgMol(record);
  const latFactor = Math.abs(u[2]);
  const substellarDot = record.locked ? u[0] : 0;
  const localTempK = Math.max(
    18,
    record.atmosphere.surfaceTempK +
      (record.locked ? 0.45 * record.atmosphere.tempSwingK * substellarDot : -0.35 * record.atmosphere.tempSwingK * (latFactor * latFactor - 0.33)) -
      record.atmosphere.lapseRateKM * Math.max(0, seaLevelOffsetM),
  );
  const localScaleHeightM = gasScaleM({ temperatureK: localTempK, molarKg }, effectiveGravityMS2);
  const meanG = Math.max(0.05, (gravityM3KgS2 * record.shape.massKg) / (figure.meanRadiusM * figure.meanRadiusM));
  const refScaleHeightM = gasScaleM({ temperatureK: record.atmosphere.surfaceTempK, molarKg }, meanG);
  const pressureExponent = clamp(-(potentialM2S2 - refPotential) / Math.max(1, meanG * refScaleHeightM), -12, 6);
  const localPressurePa = record.atmosphere.pressurePa > 0
    ? record.atmosphere.pressurePa * det.exp(pressureExponent)
    : 0;

  return succeeded({
    direction: u,
    positionM,
    radiusM,
    geometricNormal,
    plumbUp,
    effectiveGravityMS2,
    plumbTiltDeg,
    potentialM2S2,
    seaLevelOffsetM,
    underSea,
    localPressurePa,
    localScaleHeightM,
    localTempK,
  });
}

export function directionFromLatLonDeg(latitudeDeg: number, longitudeDeg: number): Vector3 {
  const lat = clamp(latitudeDeg, -90, 90) * DEG_TO_RAD;
  const lon = longitudeDeg * DEG_TO_RAD;
  const c = det.cos(lat);
  return [c * det.cos(lon), c * det.sin(lon), det.sin(lat)];
}

export function walkSurface(
  record: StrangeWorldRecord,
  fromLatDeg: number,
  fromLonDeg: number,
  toLatDeg: number,
  toLonDeg: number,
  stepCount = 16,
): Result<WalkProof, StrangeFault> {
  if (!Number.isInteger(stepCount) || stepCount < 2 || stepCount > 256) {
    return failed({ kind: 'invalid-parameter', field: 'stepCount', value: stepCount, says: 'Give a whole number of steps from 2 to 256.' });
  }
  const figure = solveFigure(record.shape);
  const startDir = directionFromLatLonDeg(fromLatDeg, fromLonDeg);
  const endDir = directionFromLatLonDeg(toLatDeg, toLonDeg);
  const steps: WalkStep[] = [];
  let totalDistanceM = 0;
  let prevPos: Vector3 | null = null;
  let prevPhi = 0;
  let minG = Infinity;
  let maxG = 0;
  let maxTilt = 0;
  let minR = Infinity;
  let maxR = 0;

  for (let i = 0; i <= stepCount; i++) {
    const frac = i / stepCount;
    const raw: Vector3 = [
      startDir[0] * (1 - frac) + endDir[0] * frac,
      startDir[1] * (1 - frac) + endDir[1] * frac,
      startDir[2] * (1 - frac) + endDir[2] * frac,
    ];
    const dir = len(raw) > 1e-6 ? unit(raw) : startDir;
    const spot = sampleShapeSpot(record, dir, figure);
    if (!spot.ok) return spot;
    const v = spot.value;
    let ds = 0;
    let gradePct = 0;
    if (prevPos !== null) {
      ds = len(sub(v.positionM, prevPos));
      totalDistanceM += ds;
      const dHeightM = (v.potentialM2S2 - prevPhi) / v.effectiveGravityMS2;
      gradePct = ds > 1e-3 ? (dHeightM / ds) * 100 : 0;
    }
    prevPos = v.positionM;
    prevPhi = v.potentialM2S2;
    minG = Math.min(minG, v.effectiveGravityMS2);
    maxG = Math.max(maxG, v.effectiveGravityMS2);
    maxTilt = Math.max(maxTilt, v.plumbTiltDeg);
    minR = Math.min(minR, v.radiusM);
    maxR = Math.max(maxR, v.radiusM);

    const latDeg = det.asin(clamp(v.direction[2], -1, 1)) * RAD_TO_DEG;
    const lonDeg = det.atan2(v.direction[1], v.direction[0]) * RAD_TO_DEG;
    steps.push({
      step: i,
      distanceM: totalDistanceM,
      latitudeDeg: latDeg,
      longitudeDeg: lonDeg,
      radiusM: v.radiusM,
      effectiveGravityMS2: v.effectiveGravityMS2,
      plumbTiltDeg: v.plumbTiltDeg,
      walkingGradePct: gradePct,
      seaLevelOffsetM: v.seaLevelOffsetM,
      localPressurePa: v.localPressurePa,
      localTempK: v.localTempK,
      underSea: v.underSea,
    });
  }

  return succeeded({
    worldId: record.id,
    shapeKind: figure.kind,
    totalDistanceM,
    minGravityMS2: minG,
    maxGravityMS2: maxG,
    maxPlumbTiltDeg: maxTilt,
    maxRadiusDeltaM: maxR - minR,
    steps,
  });
}
