import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type {
  FieldFault,
  FieldLevel,
  FieldLine,
  FieldLineTraceOptions,
  FieldModel,
  LineTopology,
} from './records';
import { rawFieldVectorT } from './sample';

function add3(a: Vector3, b: Vector3): Vector3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(v: Vector3, s: number): Vector3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function dot3(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-30 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function resamplePolyline(points: readonly Vector3[], strengths: readonly number[], targetCount: number): {
  readonly pointsM: readonly Vector3[];
  readonly fieldStrengthT: readonly number[];
  readonly lengthM: number;
} {
  if (points.length <= 1 || targetCount <= 2) {
    return { pointsM: points, fieldStrengthT: strengths, lengthM: 0 };
  }
  const cumLen = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumLen[i] = cumLen[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const totalLen = cumLen[points.length - 1]!;
  if (totalLen <= 0 || points.length <= targetCount) {
    return { pointsM: points, fieldStrengthT: strengths, lengthM: totalLen };
  }

  const outPts: Vector3[] = [];
  const outB: number[] = [];
  let seg = 0;
  for (let k = 0; k < targetCount; k++) {
    const s = (totalLen * k) / (targetCount - 1);
    while (seg + 2 < points.length && cumLen[seg + 1]! < s) seg++;
    const span = Math.max(1e-12, cumLen[seg + 1]! - cumLen[seg]!);
    const t = Math.min(1, Math.max(0, (s - cumLen[seg]!) / span));
    const a = points[seg]!;
    const b = points[seg + 1]!;
    outPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    outB.push(strengths[seg]! + (strengths[seg + 1]! - strengths[seg]!) * t);
  }
  return { pointsM: outPts, fieldStrengthT: outB, lengthM: totalLen };
}

export function traceFieldLine(
  model: FieldModel,
  startPointM: Vector3,
  options: FieldLineTraceOptions = {},
): Result<FieldLine, FieldFault> {
  if (!Number.isFinite(startPointM[0]) || !Number.isFinite(startPointM[1]) || !Number.isFinite(startPointM[2])) {
    return failed({ kind: 'non-finite-point', pointM: startPointM });
  }
  const maxSteps = options.maxSteps ?? 480;
  if (!Number.isInteger(maxSteps) || maxSteps < 4) {
    return failed({ kind: 'invalid-step-budget', maxSteps });
  }
  const startR = Math.hypot(startPointM[0], startPointM[1], startPointM[2]);
  if (startR < 0.5 * model.radiusM && model.regime !== 'none') {
    return failed({ kind: 'point-inside-core', radiusM: startR, minimumRadiusM: 0.5 * model.radiusM });
  }

  const level: FieldLevel = options.level ?? 'all-poles';
  const startB = rawFieldVectorT(model, startPointM, level);
  const startMag = Math.hypot(startB[0], startB[1], startB[2]);
  if (model.regime === 'none' || startMag <= 1e-24) {
    return succeeded({
      startPointM,
      pointsM: [startPointM],
      fieldStrengthT: [0],
      lengthM: 0,
      apexRadiusM: startR,
      lShell: startR / Math.max(1, model.radiusM),
      topology: 'interplanetary',
      northFootDir: null,
      southFootDir: null,
    });
  }

  const defaultOuter = Number.isFinite(model.outerBoundaryRadiusM)
    ? model.outerBoundaryKind === 'source-surface'
      ? Math.max(startR * 1.25, model.outerBoundaryRadiusM)
      : model.outerBoundaryRadiusM
    : Math.max(startR * 3, 18 * model.radiusM);
  const maxRadiusM = options.maxRadiusM ?? defaultOuter;
  const surfaceR = model.radiusM;

  const marchBranch = (directionSign: -1 | 1): {
    readonly pts: Vector3[];
    readonly mags: number[];
    readonly hitSurface: boolean;
    readonly footDir: Vector3 | null;
  } => {
    const pts: Vector3[] = [];
    const mags: number[] = [];
    let current = startPointM;
    let hitSurface = false;
    let footDir: Vector3 | null = null;

    const unitDirAt = (p: Vector3): Vector3 | null => {
      const b = rawFieldVectorT(model, p, level);
      const m = Math.hypot(b[0], b[1], b[2]);
      if (m <= 1e-25) return null;
      return [(directionSign * b[0]) / m, (directionSign * b[1]) / m, (directionSign * b[2]) / m];
    };

    for (let step = 0; step < maxSteps; step++) {
      const r = Math.hypot(current[0], current[1], current[2]);
      const b = rawFieldVectorT(model, current, level);
      const mag = Math.hypot(b[0], b[1], b[2]);
      if (step > 0) {
        pts.push(current);
        mags.push(mag);
      }
      if (mag <= 1e-25) break;
      if (r <= surfaceR && step > 0) {
        hitSurface = true;
        footDir = unit3(current);
        break;
      }
      if (r >= maxRadiusM && step > 0) break;

      const altitudeM = Math.max(0, r - surfaceR);
      const stepSizeM = Math.min(0.18 * r, Math.max(0.002 * surfaceR, 0.08 * altitudeM + 0.004 * surfaceR));

      // source: classical 4th-order Runge-Kutta streamline integration along unit magnetic tangent +/- B / |B|
      const k1 = unitDirAt(current);
      if (!k1) break;
      const k2 = unitDirAt(add3(current, scale3(k1, 0.5 * stepSizeM))) ?? k1;
      const k3 = unitDirAt(add3(current, scale3(k2, 0.5 * stepSizeM))) ?? k2;
      const k4 = unitDirAt(add3(current, scale3(k3, stepSizeM))) ?? k3;

      const next: Vector3 = [
        current[0] + (stepSizeM / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
        current[1] + (stepSizeM / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
        current[2] + (stepSizeM / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
      ];
      const nextR = Math.hypot(next[0], next[1], next[2]);

      if (nextR <= surfaceR && r >= surfaceR) {
        const frac = (r - surfaceR) / Math.max(1e-6, r - nextR);
        const hitPt: Vector3 = [
          current[0] + (next[0] - current[0]) * frac,
          current[1] + (next[1] - current[1]) * frac,
          current[2] + (next[2] - current[2]) * frac,
        ];
        const hitDir = unit3(hitPt);
        const exactSurfacePt = scale3(hitDir, surfaceR);
        const hitB = rawFieldVectorT(model, exactSurfacePt, level);
        pts.push(exactSurfacePt);
        mags.push(Math.hypot(hitB[0], hitB[1], hitB[2]));
        hitSurface = true;
        footDir = hitDir;
        break;
      }

      current = next;
    }

    return { pts, mags, hitSurface, footDir };
  };

  const backward = marchBranch(-1);
  const forward = marchBranch(1);

  const orderedPts: Vector3[] = [...[...backward.pts].reverse(), startPointM, ...forward.pts];
  const orderedMags: number[] = [...[...backward.mags].reverse(), startMag, ...forward.mags];

  let apexRadiusM = startR;
  for (const p of orderedPts) {
    apexRadiusM = Math.max(apexRadiusM, Math.hypot(p[0], p[1], p[2]));
  }

  let topology: LineTopology = 'interplanetary';
  let northFootDir: Vector3 | null = null;
  let southFootDir: Vector3 | null = null;

  if (backward.hitSurface && forward.hitSurface) {
    topology = 'closed';
    northFootDir = backward.footDir;
    southFootDir = forward.footDir;
  } else if (backward.hitSurface) {
    const outGoingNorth = dot3(backward.footDir!, model.dipoleAxis) >= 0;
    topology = outGoingNorth ? 'open-north' : 'open-south';
    if (outGoingNorth) northFootDir = backward.footDir;
    else southFootDir = backward.footDir;
  } else if (forward.hitSurface) {
    const inGoingNorth = dot3(forward.footDir!, model.dipoleAxis) >= 0;
    topology = inGoingNorth ? 'open-north' : 'open-south';
    if (inGoingNorth) northFootDir = forward.footDir;
    else southFootDir = forward.footDir;
  }

  const resampled = options.sampleCount
    ? resamplePolyline(orderedPts, orderedMags, options.sampleCount)
    : resamplePolyline(orderedPts, orderedMags, orderedPts.length);

  return succeeded({
    startPointM,
    pointsM: resampled.pointsM,
    fieldStrengthT: resampled.fieldStrengthT,
    lengthM: resampled.lengthM,
    apexRadiusM,
    lShell: apexRadiusM / Math.max(1, surfaceR),
    topology,
    northFootDir,
    southFootDir,
  });
}
