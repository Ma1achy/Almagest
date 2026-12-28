import { cross as cross3 } from '../../../core/math/vec';
import type { SubsurfaceDipole } from '../../../core/physics/dynamics/harmonics';
import { childOf, draw } from '../../../core/random/chain';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { steps, window, words, YEAR_S, type Moment } from '../../../universe/time/clock';
import type { InsideProfile } from '../interiors/records';
import { evaluatePointDipoleT } from '../../../core/physics/dynamics/harmonics';
import type { FieldModel, ReversalState } from './records';

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}


// source: Cande & Kent 1995 JGR 100, 6093 geomagnetic polarity chrons (~300-600 kyr, transition ~6 kyr)
export function planetaryReversalAt(seed: number, moment: Moment): ReversalState {
  const chronYears = 3.2e5 + 3.6e5 * draw(seed, 'field.chron-years');
  const chronSteps = steps(chronYears * YEAR_S);
  // source: offset by 0.35 chron so moment=0n sits safely inside a stable chron rather than on a boundary
  const w = window(moment, chronSteps, -(chronSteps / 3n));
  const [lo] = words(w.number);
  const chronIndex = lo | 0;
  const polaritySign: -1 | 1 = w.number === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', chronIndex) < 0.5 ? -1 : 1);
  const nextSign: -1 | 1 = (w.number + 1n) === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', (chronIndex + 1) | 0) < 0.5 ? -1 : 1);

  const halfTransitionShare = Math.min(0.04, 3000 / chronYears);
  if (polaritySign !== nextSign && w.share > 1 - halfTransitionShare) {
    const u = (1 - w.share) / halfTransitionShare;
    return {
      polaritySign,
      dipoleScale01: Math.max(0.08, u),
      inTransition: true,
      chronIndex,
      cyclePhase01: w.share,
    };
  }
  const prevSign: -1 | 1 = (w.number - 1n) === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', (chronIndex - 1) | 0) < 0.5 ? -1 : 1);
  if (polaritySign !== prevSign && w.share < halfTransitionShare) {
    const u = w.share / halfTransitionShare;
    return {
      polaritySign,
      dipoleScale01: Math.max(0.08, u),
      inTransition: true,
      chronIndex,
      cyclePhase01: w.share,
    };
  }
  return {
    polaritySign,
    dipoleScale01: 1,
    inTransition: false,
    chronIndex,
    cyclePhase01: w.share,
  };
}

// source: Purucker et al. 2000 GRL 27, 2449 & Acuna et al. 1999 Science 284, 790 equivalent-source crustal dipoles
export function buildCrustalPatches(profile: InsideProfile): readonly SubsurfaceDipole[] {
  const s = childOf(profile.seed, 'land', 7);
  const count = 22;
  const rM = profile.shape.meanRadiusM;
  const burialDepthM = Math.max(15000, Math.min(75000, 0.014 * rM));
  const sourceRadiusM = rM - burialDepthM;
  // source: Mars crustal anomalies reach ~1500 nT at surface over ~150 km scale; lunar anomalies ~20-150 nT
  const massScale = Math.min(2.2, Math.max(0.08, (profile.massKg / 6.417e23) ** 0.65));
  const peakSurfaceT = 1.2e-6 * massScale;
  const patches: SubsurfaceDipole[] = [];
  const highlandsNorth = draw(s, 'field.dichotomy') < 0.5 ? 1 : -1;

  for (let i = 0; i < count; i++) {
    const uLat = draw(s, 'field.patch-lat', i);
    const biasedZ = highlandsNorth * (1 - 1.55 * (uLat ** 1.35));
    const z = Math.max(-0.98, Math.min(0.98, biasedZ));
    const lon = 2 * Math.PI * draw(s, 'field.patch-lon', i);
    const xy = Math.sqrt(Math.max(0, 1 - z * z));
    const dir: Vector3 = [xy * Math.cos(lon), xy * Math.sin(lon), z];
    const east: Vector3 = [-Math.sin(lon), Math.cos(lon), 0];
    const north = cross3(dir, east);

    const orientAngle = 2 * Math.PI * draw(s, 'field.patch-orient', i);
    const radialTilt = 0.5 * (2 * draw(s, 'field.patch-radial', i) - 1);
    const strengthShare = 0.3 + 1.2 * (draw(s, 'field.patch-amp', i) ** 1.4);
    const momentMag = peakSurfaceT * strengthShare * (burialDepthM ** 3);
    const horizMag = Math.sqrt(Math.max(0, 1 - radialTilt * radialTilt));
    const mDir = unit3([
      radialTilt * dir[0] + horizMag * (Math.cos(orientAngle) * east[0] + Math.sin(orientAngle) * north[0]),
      radialTilt * dir[1] + horizMag * (Math.cos(orientAngle) * east[1] + Math.sin(orientAngle) * north[1]),
      radialTilt * dir[2] + horizMag * (Math.cos(orientAngle) * east[2] + Math.sin(orientAngle) * north[2]),
    ]);

    patches.push({
      positionM: [dir[0] * sourceRadiusM, dir[1] * sourceRadiusM, dir[2] * sourceRadiusM],
      momentTm3: [mDir[0] * momentMag, mDir[1] * momentMag, mDir[2] * momentMag],
      label: `crustal-patch-${i}`,
    });
  }
  return patches;
}

export function crustalFieldModel(
  profile: InsideProfile,
  moment: Moment,
  rotationAngleRad: number,
): FieldModel {
  const rM = profile.shape.meanRadiusM;
  const patches = buildCrustalPatches(profile);
  let maxSurfaceT = 0;
  for (const patch of patches) {
    const len = Math.hypot(patch.positionM[0], patch.positionM[1], patch.positionM[2]);
    const surfacePoint: Vector3 = len > 0
      ? [(patch.positionM[0] / len) * rM, (patch.positionM[1] / len) * rM, (patch.positionM[2] / len) * rM]
      : [0, 0, rM];
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (const p of patches) {
      const b = evaluatePointDipoleT(surfacePoint, p);
      bx += b[0];
      by += b[1];
      bz += b[2];
    }
    maxSurfaceT = Math.max(maxSurfaceT, Math.hypot(bx, by, bz));
  }

  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'crustal-patches',
    scalarStrengthT: 0.25 * maxSurfaceT,
    surfaceEquatorialDipoleT: 0,
    surfaceMaxT: maxSurfaceT,
    dipoleAxis: [0, 0, 1],
    dipoleTiltRad: 0,
    dipoleMomentTm3: [0, 0, 0],
    gaussG: [],
    gaussH: [],
    subsurfaceDipoles: patches,
    reversal: { polaritySign: 1, dipoleScale01: 0, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
    outerBoundaryRadiusM: Infinity,
    outerBoundaryKind: 'infinity',
    profile,
  };
}

export function unmagnetizedFieldModel(
  profile: InsideProfile,
  moment: Moment,
  rotationAngleRad: number,
): FieldModel {
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: profile.shape.meanRadiusM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'none',
    scalarStrengthT: 0,
    surfaceEquatorialDipoleT: 0,
    surfaceMaxT: 0,
    dipoleAxis: [0, 0, 1],
    dipoleTiltRad: 0,
    dipoleMomentTm3: [0, 0, 0],
    gaussG: [],
    gaussH: [],
    subsurfaceDipoles: [],
    reversal: { polaritySign: 1, dipoleScale01: 0, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
    outerBoundaryRadiusM: Infinity,
    outerBoundaryKind: 'infinity',
    profile,
  };
}
