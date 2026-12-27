import { failed, succeeded, type Result } from '../../core/result';
import type { Vector3 } from '../../core/light/sunlight';
import { evaluateGaussHarmonicsT, evaluatePointDipoleT, rotateZ } from './harmonics';
import { starField, type StarField } from './star/law';
import type {
  FieldFault,
  FieldLevel,
  FieldLine,
  FieldLineTraceOptions,
  FieldModel,
  FieldSample,
  LineTopology,
} from './records';

const NO_POLES: StarField['poles'] = [];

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

// source: Parker 1958 ApJ 128, 664 divergence-free interplanetary spiral continuation beyond R_ss: B_r = B_ss*(R_ss/r)^2, B_phi = -B_r * Omega * (r - R_ss) * sin(theta) / v_w
function evaluateWindSpiralOutsideSourceSurfaceT(model: FieldModel, pointM: Vector3, level: FieldLevel): Vector3 {
  const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
  const rss = model.outerBoundaryRadiusM;
  if (r <= 0 || !Number.isFinite(rss)) return [0, 0, 0];
  const dir: Vector3 = [pointM[0] / r, pointM[1] / r, pointM[2] / r];
  const windMs = Math.max(8e4, (model.windSpeedKmS ?? 430) * 1e3);
  const absSpinS = Math.abs(model.spinPeriodS);
  const omega = absSpinS > 0 && Number.isFinite(absSpinS)
    ? (Math.sign(model.spinPeriodS) * 2 * Math.PI) / absSpinS
    : 0;
  const lagAngle = (-omega * (r - rss)) / windMs;
  const footDir = rotateZ(dir, lagAngle);
  const footAtRss: Vector3 = [footDir[0] * rss, footDir[1] * rss, footDir[2] * rss];
  const bAtRss = rawFieldVectorT(model, footAtRss, level, true);
  const brAtRss = dot3(bAtRss, footDir);
  const br = brAtRss * ((rss / r) ** 2);

  const xy = Math.hypot(pointM[0], pointM[1]);
  const sinTheta = xy / r;
  const phiHat: Vector3 = xy > 1e-9 ? [-pointM[1] / xy, pointM[0] / xy, 0] : [0, 1, 0];
  const bPhi = (-br * omega * (r - rss) * sinTheta) / windMs;

  return [
    br * dir[0] + bPhi * phiHat[0],
    br * dir[1] + bPhi * phiHat[1],
    br * dir[2] + bPhi * phiHat[2],
  ];
}

function rawFieldVectorT(
  model: FieldModel,
  pointM: Vector3,
  level: FieldLevel,
  clampInsideSourceSurface = false,
): Vector3 {
  if (model.regime === 'none') return [0, 0, 0];
  const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
  if (r <= 0) return [0, 0, model.scalarStrengthT];

  if (level === 'scalar') {
    const scale = model.scalarStrengthT * ((model.radiusM / Math.max(model.radiusM, r)) ** 3);
    return [0, 0, scale];
  }

  if (
    !clampInsideSourceSurface
    && model.outerBoundaryKind === 'source-surface'
    && r > model.outerBoundaryRadiusM
  ) {
    return evaluateWindSpiralOutsideSourceSurfaceT(model, pointM, level);
  }

  const bodyFixedM = rotateZ(pointM, -model.rotationAngleRad);
  if (model.star) {
    const radii: Vector3 = [bodyFixedM[0] / model.radiusM, bodyFixedM[1] / model.radiusM, bodyFixedM[2] / model.radiusM];
    // source: 1 G = 1e-4 T
    const gauss = starField(level === 'dipole' ? { m: model.star.m, rss: model.star.rss, poles: NO_POLES } : model.star, radii);
    return rotateZ([gauss[0] * 1e-4, gauss[1] * 1e-4, gauss[2] * 1e-4], model.rotationAngleRad);
  }
  const maxDegree: 1 | 3 = level === 'dipole' ? 1 : 3;
  let bBody = evaluateGaussHarmonicsT(bodyFixedM, model.radiusM, model.gaussG, model.gaussH, maxDegree);

  if (model.outerBoundaryKind === 'source-surface') {
    // source: Altschuler & Newkirk 1969 Solar Phys. 9, 131, the dipole's term that stands the field upright at the source surface
    const overRss = (model.radiusM / model.outerBoundaryRadiusM) ** 3 * 1e-9;
    bBody = [bBody[0] + (model.gaussG[1] ?? 0) * overRss, bBody[1] + (model.gaussH[1] ?? 0) * overRss, bBody[2] + (model.gaussG[0] ?? 0) * overRss];
  }

  if (level === 'all-poles' && model.subsurfaceDipoles.length > 0) {
    let px = 0;
    let py = 0;
    let pz = 0;
    for (const dip of model.subsurfaceDipoles) {
      const b = evaluatePointDipoleT(bodyFixedM, dip);
      px += b[0];
      py += b[1];
      pz += b[2];
    }
    bBody = [bBody[0] + px, bBody[1] + py, bBody[2] + pz];
  }

  let bSpace = rotateZ(bBody, model.rotationAngleRad);

  if (model.imageDipole && r <= model.outerBoundaryRadiusM * 1.02) {
    const img = evaluatePointDipoleT(pointM, model.imageDipole);
    bSpace = add3(bSpace, img);
  }

  return bSpace;
}

export function fieldAtPoint(
  model: FieldModel,
  pointM: Vector3,
  level: FieldLevel = 'all-poles',
): Result<FieldSample, FieldFault> {
  if (!Number.isFinite(pointM[0]) || !Number.isFinite(pointM[1]) || !Number.isFinite(pointM[2])) {
    return failed({ kind: 'non-finite-point', pointM });
  }
  const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
  const minSafeRadiusM = 0.2 * model.radiusM;
  if (r < minSafeRadiusM && model.regime !== 'none') {
    return failed({ kind: 'point-inside-core', radiusM: r, minimumRadiusM: minSafeRadiusM });
  }

  const vectorT = rawFieldVectorT(model, pointM, level);
  const magnitudeT = Math.hypot(vectorT[0], vectorT[1], vectorT[2]);
  const rHat: Vector3 = r > 0 ? [pointM[0] / r, pointM[1] / r, pointM[2] / r] : [0, 0, 1];
  const radialT = dot3(vectorT, rHat);
  const horizontalT = Math.sqrt(Math.max(0, magnitudeT * magnitudeT - radialT * radialT));

  let region: FieldSample['region'] = 'magnetosphere';
  if (model.regime === 'none') {
    region = 'unmagnetized';
  } else if (r < model.radiusM * 0.999) {
    region = 'interior-shell';
  } else if (r <= model.radiusM * 1.005) {
    region = 'surface';
  } else if (model.outerBoundaryKind === 'source-surface') {
    region = r <= model.outerBoundaryRadiusM ? 'corona' : 'wind-spiral';
  } else if (model.outerBoundaryKind === 'light-cylinder' && r > model.outerBoundaryRadiusM) {
    region = 'pulsar-wind';
  } else if (model.outerBoundaryKind === 'magnetopause' && r > model.outerBoundaryRadiusM) {
    region = 'wind-spiral';
  }

  return succeeded({
    pointM,
    radiusM: r,
    level,
    vectorT,
    magnitudeT,
    radialT,
    horizontalT,
    region,
  });
}

export function fieldOnGround(model: FieldModel, direction: Vector3, radiusM = model.radiusM): Result<FieldSample, FieldFault> {
  const turned = rotateZ(direction, model.rotationAngleRad);
  const sample = fieldAtPoint(model, [turned[0] * radiusM, turned[1] * radiusM, turned[2] * radiusM]);
  if (!sample.ok) return sample;
  return succeeded({ ...sample.value, pointM: [direction[0] * radiusM, direction[1] * radiusM, direction[2] * radiusM], vectorT: rotateZ(sample.value.vectorT, -model.rotationAngleRad) });
}

// source: 4th-order central finite-difference divergence stencil (div B) / (|B| / r) to verify source-free Maxwell law div(B) = 0
export function normalizedDivergenceAt(
  model: FieldModel,
  pointM: Vector3,
  level: FieldLevel = 'all-poles',
): number {
  const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
  const h = Math.max(1, 1e-4 * r);
  const bCenter = rawFieldVectorT(model, pointM, level);
  const bMag = Math.hypot(bCenter[0], bCenter[1], bCenter[2]);
  if (bMag <= 1e-24) return 0;

  const sampleComp = (axis: 0 | 1 | 2, delta: number): number => {
    const p: Vector3 = [
      pointM[0] + (axis === 0 ? delta : 0),
      pointM[1] + (axis === 1 ? delta : 0),
      pointM[2] + (axis === 2 ? delta : 0),
    ];
    return rawFieldVectorT(model, p, level)[axis];
  };

  let div = 0;
  for (const axis of [0, 1, 2] as const) {
    const fm2 = sampleComp(axis, -2 * h);
    const fm1 = sampleComp(axis, -h);
    const fp1 = sampleComp(axis, h);
    const fp2 = sampleComp(axis, 2 * h);
    div += (fm2 - 8 * fm1 + 8 * fp1 - fp2) / (12 * h);
  }
  return Math.abs(div) / (bMag / Math.max(1, r));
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
