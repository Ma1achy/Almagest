import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { evaluateGaussHarmonicsT, evaluatePointDipoleT, rotateZ } from './harmonics';
import { starField, type StarField } from './star/law';
import type { FieldFault, FieldLevel, FieldModel, FieldSample } from './records';

const NO_POLES: StarField['poles'] = [];

function add3(a: Vector3, b: Vector3): Vector3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function dot3(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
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

export function rawFieldVectorT(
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
    const gauss = starField(
      level === 'dipole' ? { m: model.star.m, rss: model.star.rss, poles: NO_POLES } : model.star,
      radii,
    );
    return rotateZ([gauss[0] * 1e-4, gauss[1] * 1e-4, gauss[2] * 1e-4], model.rotationAngleRad);
  }
  const maxDegree: 1 | 3 = level === 'dipole' ? 1 : 3;
  let bBody = evaluateGaussHarmonicsT(bodyFixedM, model.radiusM, model.gaussG, model.gaussH, maxDegree);

  if (model.outerBoundaryKind === 'source-surface') {
    // source: Altschuler & Newkirk 1969 Solar Phys. 9, 131, the dipole's term that stands the field upright at the source surface
    const overRss = (model.radiusM / model.outerBoundaryRadiusM) ** 3 * 1e-9;
    bBody = [
      bBody[0] + (model.gaussG[1] ?? 0) * overRss,
      bBody[1] + (model.gaussH[1] ?? 0) * overRss,
      bBody[2] + (model.gaussG[0] ?? 0) * overRss,
    ];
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

export function fieldOnGround(
  model: FieldModel,
  direction: Vector3,
  radiusM = model.radiusM,
): Result<FieldSample, FieldFault> {
  const turned = rotateZ(direction, model.rotationAngleRad);
  const sample = fieldAtPoint(model, [turned[0] * radiusM, turned[1] * radiusM, turned[2] * radiusM]);
  if (!sample.ok) return sample;
  return succeeded({
    ...sample.value,
    pointM: [direction[0] * radiusM, direction[1] * radiusM, direction[2] * radiusM],
    vectorT: rotateZ(sample.value.vectorT, -model.rotationAngleRad),
  });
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
