import type { Millimetres } from '../../../../core/units';
import type { CatEyeGeometry } from '../capture/records';
import { interfaceReflectanceFromCos, lensAxialTransmission } from './coating';
import {
  lensBreathingFromParaxial,
  refractiveIndicesBeforeAfter,
  stopRadiusForFNumberMm,
  surfaceVertexPositionsMm,
  traceParaxialLens,
  type ParaxialSummary,
} from './paraxial';
import { coatingLayersForSurface, type LensPrescription, type LensSurface, type ThinFilmLayer } from './prescription';

export interface PreparedRayTraceContext {
  readonly surfaces: readonly LensSurface[];
  readonly zPos: readonly number[];
  readonly before: readonly number[];
  readonly after: readonly number[];
  readonly layers: readonly (readonly ThinFilmLayer[])[];
  readonly wavelengthNm: number;
  readonly sensorZMm: number;
}

export function prepareRayTraceContext(
  surfaces: readonly LensSurface[],
  wavelengthNm: number,
  sensorZOverrideMm?: number,
): PreparedRayTraceContext {
  const zPos = surfaceVertexPositionsMm(surfaces);
  const { before, after } = refractiveIndicesBeforeAfter(surfaces, wavelengthNm);
  const layers = surfaces.map(coatingLayersForSurface);
  const count = surfaces.length;
  const sensorZMm = sensorZOverrideMm ?? (count > 0 ? zPos[count - 1]! + surfaces[count - 1]!.thicknessMm : 0);
  return { surfaces, zPos, before, after, layers, wavelengthNm, sensorZMm };
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RayTraceHit {
  readonly survived: boolean;
  readonly sensorXMm: number;
  readonly sensorYMm: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly irisUMm: number;
  readonly irisVMm: number;
  readonly maxRelAperture: number;
  readonly weight: number;
  readonly oplMm: number;
  readonly minHitRatio: number;
}

export interface LensDerivedOptics {
  readonly paraxial: ParaxialSummary;
  readonly transmission: number;
  readonly breathing: number;
  readonly vignettingStops: number;
  readonly catEye: CatEyeGeometry;
  readonly swirl: number;
  readonly longitudinalSphericalMm: Millimetres;
  readonly sphericalRimStrength: number;
  readonly longitudinalChromaticMm: Millimetres;
  readonly lateralChromaticUm: number;
  readonly mouldRingAmplitudeUm: number;
  readonly mouldRingCycles: number;
  readonly rmsSpotRadiusMm: Millimetres;
}

function surfaceSagZ(r2: number, surface: LensSurface): number {
  const radius = surface.radiusMm;
  let z = 0;
  if (Number.isFinite(radius) && Math.abs(radius) > 1e-6) {
    const c = 1 / radius;
    const conic = surface.conic ?? 0;
    const disc = 1 - (1 + conic) * c * c * r2;
    if (disc <= 0) return NaN;
    z = (c * r2) / (1 + Math.sqrt(disc));
  }
  const a4 = surface.asphereA4 ?? 0;
  const a6 = surface.asphereA6 ?? 0;
  if (a4 !== 0 || a6 !== 0) {
    const r4 = r2 * r2;
    z += a4 * r4 + a6 * r4 * r2;
  }
  return z;
}

function surfaceNormalAt(x: number, y: number, surface: LensSurface): Vec3 {
  const r2 = x * x + y * y;
  const radius = surface.radiusMm;
  let dzDrOverR = 0;
  if (Number.isFinite(radius) && Math.abs(radius) > 1e-6) {
    const c = 1 / radius;
    const conic = surface.conic ?? 0;
    const disc = Math.max(1e-9, 1 - (1 + conic) * c * c * r2);
    dzDrOverR = c / Math.sqrt(disc);
  }
  const a4 = surface.asphereA4 ?? 0;
  const a6 = surface.asphereA6 ?? 0;
  if (a4 !== 0 || a6 !== 0) {
    dzDrOverR += 4 * a4 * r2 + 6 * a6 * r2 * r2;
  }
  const nx = -x * dzDrOverR;
  const ny = -y * dzDrOverR;
  const nz = 1;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  return { x: nx * invLen, y: ny * invLen, z: nz * invLen };
}

function intersectSurface(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  zVertex: number,
  surface: LensSurface,
): { readonly t: number; readonly x: number; readonly y: number; readonly z: number } | null {
  const radius = surface.radiusMm;
  const isFlat = !Number.isFinite(radius) || Math.abs(radius) < 1e-6;
  const hasAsphere = (surface.conic ?? 0) !== 0 || (surface.asphereA4 ?? 0) !== 0 || (surface.asphereA6 ?? 0) !== 0;

  let t: number;
  if (isFlat) {
    if (Math.abs(dz) < 1e-12) return null;
    t = (zVertex - oz) / dz;
  } else {
    const cz = zVertex + radius;
    const ez = oz - cz;
    const b = ox * dx + oy * dy + ez * dz;
    const c = ox * ox + oy * oy + ez * ez - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const sqrtDisc = Math.sqrt(disc);
    const t1 = -b - sqrtDisc;
    const t2 = -b + sqrtDisc;
    const z1 = oz + t1 * dz - zVertex;
    const z2 = oz + t2 * dz - zVertex;
    t = Math.abs(z1) <= Math.abs(z2) ? t1 : t2;
  }

  if (hasAsphere) {
    for (let iter = 0; iter < 5; iter++) {
      const px = ox + t * dx;
      const py = oy + t * dy;
      const pz = oz + t * dz;
      const sag = surfaceSagZ(px * px + py * py, surface);
      if (!Number.isFinite(sag)) return null;
      const fVal = pz - (zVertex + sag);
      if (Math.abs(fVal) < 1e-9) break;
      const n = surfaceNormalAt(px, py, surface);
      const dfDt = n.x * dx + n.y * dy + n.z * dz;
      if (Math.abs(dfDt) < 1e-9) return null;
      t -= (fVal * n.z) / dfDt;
    }
  }

  const x = ox + t * dx;
  const y = oy + t * dy;
  const z = oz + t * dz;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { t, x, y, z };
}

function interactSurface(
  dx: number,
  dy: number,
  dz: number,
  nx: number,
  ny: number,
  nz: number,
  nFrom: number,
  nTo: number,
  reflect: boolean,
): { readonly dx: number; readonly dy: number; readonly dz: number; readonly cosInc: number } | null {
  let fnx = nx;
  let fny = ny;
  let fnz = nz;
  let cosInc = -(dx * fnx + dy * fny + dz * fnz);
  if (cosInc < 0) {
    fnx = -fnx;
    fny = -fny;
    fnz = -fnz;
    cosInc = -cosInc;
  }
  if (reflect) {
    const rx = dx + 2 * cosInc * fnx;
    const ry = dy + 2 * cosInc * fny;
    const rz = dz + 2 * cosInc * fnz;
    const inv = 1 / Math.hypot(rx, ry, rz);
    return { dx: rx * inv, dy: ry * inv, dz: rz * inv, cosInc };
  }
  const eta = nFrom / nTo;
  const sinT2 = eta * eta * Math.max(0, 1 - cosInc * cosInc);
  if (sinT2 >= 1) return null;
  const cosT = Math.sqrt(1 - sinT2);
  const k = eta * cosInc - cosT;
  const tx = eta * dx + k * fnx;
  const ty = eta * dy + k * fny;
  const tz = eta * dz + k * fnz;
  const inv = 1 / Math.hypot(tx, ty, tz);
  return { dx: tx * inv, dy: ty * inv, dz: tz * inv, cosInc };
}

const DEAD_HIT: RayTraceHit = {
  survived: false,
  sensorXMm: 0,
  sensorYMm: 0,
  dirX: 0,
  dirY: 0,
  dirZ: 1,
  irisUMm: 0,
  irisVMm: 0,
  maxRelAperture: 99,
  weight: 0,
  oplMm: 0,
  minHitRatio: 0,
};

export function traceRayThroughLens(
  surfaces: readonly LensSurface[],
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  wavelengthNm: number,
  stopRadiusMm?: number,
  sensorZOverrideMm?: number,
): RayTraceHit {
  const count = surfaces.length;
  if (count === 0) return DEAD_HIT;
  const zPos = surfaceVertexPositionsMm(surfaces);
  const { before, after } = refractiveIndicesBeforeAfter(surfaces, wavelengthNm);
  const invD = 1 / Math.hypot(dirX, dirY, dirZ);
  let ox = originX;
  let oy = originY;
  let oz = originZ;
  let dx = dirX * invD;
  let dy = dirY * invD;
  let dz = dirZ * invD;
  let weight = 1.0;
  let opl = 0.0;
  let maxRel = 0.0;
  let irisU = 0;
  let irisV = 0;

  for (let i = 0; i < count; i++) {
    const s = surfaces[i]!;
    const hit = intersectSurface(ox, oy, oz, dx, dy, dz, zPos[i]!, s);
    if (!hit) return DEAD_HIT;
    const rHit = Math.hypot(hit.x, hit.y);
    const limit = s.isStop && stopRadiusMm !== undefined ? Math.min(s.semiDiameterMm, stopRadiusMm) : s.semiDiameterMm;
    const rel = rHit / Math.max(1e-6, limit);
    if (rel > maxRel) maxRel = rel;
    if (rHit > limit) return DEAD_HIT;
    if ((s.innerSemiDiameterMm ?? 0) > 0 && rHit < s.innerSemiDiameterMm!) return DEAD_HIT;
    if (s.isStop) {
      irisU = hit.x;
      irisV = hit.y;
    }
    opl += hit.t * before[i]!;
    ox = hit.x;
    oy = hit.y;
    oz = hit.z;
    if (!s.isStop) {
      const n = surfaceNormalAt(ox, oy, s);
      const next = interactSurface(dx, dy, dz, n.x, n.y, n.z, before[i]!, after[i]!, s.isMirror === true);
      if (!next) return DEAD_HIT;
      const refl = interfaceReflectanceFromCos(before[i]!, after[i]!, next.cosInc, wavelengthNm, s);
      weight *= s.isMirror ? refl : 1 - refl;
      dx = next.dx;
      dy = next.dy;
      dz = next.dz;
    }
  }

  const sensorZ = sensorZOverrideMm ?? (zPos[count - 1]! + surfaces[count - 1]!.thicknessMm);
  if (Math.abs(dz) < 1e-12) return DEAD_HIT;
  const tSensor = (sensorZ - oz) / dz;
  const sx = ox + tSensor * dx;
  const sy = oy + tSensor * dy;
  opl += tSensor * after[count - 1]!;

  return {
    survived: true,
    sensorXMm: sx,
    sensorYMm: sy,
    dirX: dx,
    dirY: dy,
    dirZ: dz,
    irisUMm: irisU,
    irisVMm: irisV,
    maxRelAperture: maxRel,
    weight,
    oplMm: opl,
    minHitRatio: maxRel,
  };
}

export function traceGhostRayWithContext(
  ctx: PreparedRayTraceContext,
  bounceA: number,
  bounceB: number,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  stopRadiusMm: number,
): RayTraceHit {
  const { surfaces, zPos, before, after, layers, wavelengthNm, sensorZMm } = ctx;
  const count = surfaces.length;
  if (bounceA <= bounceB || bounceA >= count || bounceB < 0) return DEAD_HIT;
  const invD = 1 / Math.hypot(dirX, dirY, dirZ);
  let ox = originX;
  let oy = originY;
  let oz = originZ;
  let dx = dirX * invD;
  let dy = dirY * invD;
  let dz = dirZ * invD;
  let weight = 1.0;
  let maxRel = 0.0;
  let irisU = 0;
  let irisV = 0;
  let hasIris = false;

  const stepSurface = (idx: number, forwardPass: boolean, forceReflect: boolean): boolean => {
    const s = surfaces[idx]!;
    if (s.isMirror && forceReflect) return false;
    const hit = intersectSurface(ox, oy, oz, dx, dy, dz, zPos[idx]!, s);
    if (!hit) return false;
    const rHit = Math.hypot(hit.x, hit.y);
    const limit = s.isStop ? Math.min(s.semiDiameterMm, stopRadiusMm) : s.semiDiameterMm;
    const rel = rHit / Math.max(1e-6, limit);
    if (rel > maxRel) maxRel = rel;
    if (rHit > s.semiDiameterMm * 1.001) return false;
    if ((s.innerSemiDiameterMm ?? 0) > 0 && rHit < s.innerSemiDiameterMm!) return false;
    if (s.isStop) {
      if (rHit > limit) return false;
      irisU = hit.x;
      irisV = hit.y;
      hasIris = true;
      ox = hit.x;
      oy = hit.y;
      oz = hit.z;
      return true;
    }
    ox = hit.x;
    oy = hit.y;
    oz = hit.z;
    const nFrom = forwardPass ? before[idx]! : after[idx]!;
    const nTo = forwardPass ? after[idx]! : before[idx]!;
    const doReflect = forceReflect || s.isMirror === true;
    const n = surfaceNormalAt(ox, oy, s);
    const next = interactSurface(dx, dy, dz, n.x, n.y, n.z, nFrom, nTo, doReflect);
    if (!next) return false;
    const refl = interfaceReflectanceFromCos(nFrom, nTo, next.cosInc, wavelengthNm, s, layers[idx]);
    weight *= doReflect ? refl : 1 - refl;
    if (!(weight > 1e-14)) return false;
    dx = next.dx;
    dy = next.dy;
    dz = next.dz;
    return true;
  };

  for (let i = 0; i < bounceA; i++) {
    if (!stepSurface(i, true, false)) return DEAD_HIT;
  }
  if (!stepSurface(bounceA, true, true)) return DEAD_HIT;
  for (let i = bounceA - 1; i > bounceB; i--) {
    if (!stepSurface(i, false, false)) return DEAD_HIT;
  }
  if (!stepSurface(bounceB, false, true)) return DEAD_HIT;
  for (let i = bounceB + 1; i < count; i++) {
    if (!stepSurface(i, true, false)) return DEAD_HIT;
  }

  if (Math.abs(dz) < 1e-12) return DEAD_HIT;
  const tSensor = (sensorZMm - oz) / dz;
  if (!Number.isFinite(tSensor)) return DEAD_HIT;
  const sx = ox + tSensor * dx;
  const sy = oy + tSensor * dy;
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return DEAD_HIT;

  return {
    survived: true,
    sensorXMm: sx,
    sensorYMm: sy,
    dirX: dx,
    dirY: dy,
    dirZ: dz,
    irisUMm: hasIris ? irisU : 0,
    irisVMm: hasIris ? irisV : 0,
    maxRelAperture: maxRel,
    weight,
    oplMm: 0,
    minHitRatio: maxRel,
  };
}

export function traceGhostRay(
  surfaces: readonly LensSurface[],
  bounceA: number,
  bounceB: number,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  wavelengthNm: number,
  stopRadiusMm: number,
  sensorZOverrideMm?: number,
): RayTraceHit {
  const ctx = prepareRayTraceContext(surfaces, wavelengthNm, sensorZOverrideMm);
  return traceGhostRayWithContext(ctx, bounceA, bounceB, originX, originY, originZ, dirX, dirY, dirZ, stopRadiusMm);
}

function focusInterceptZMm(
  surfaces: readonly LensSurface[],
  rayHeightMm: number,
  wavelengthNm: number,
  sensorZ: number,
  enpZ: number,
): number | null {
  const hit = traceRayThroughLens(surfaces, rayHeightMm, 0, enpZ - 50, 0, 0, 1, wavelengthNm, undefined, sensorZ);
  if (!hit.survived || Math.abs(hit.dirX) < 1e-12) return null;
  return sensorZ - (hit.sensorXMm * hit.dirZ) / hit.dirX;
}

export function analyzeLensOptics(prescription: LensPrescription, fNumber?: number): LensDerivedOptics {
  const surfaces = prescription.surfaces;
  const paraxial = traceParaxialLens(surfaces, 587.56);
  const transmission = lensAxialTransmission(surfaces, 550);
  const breathing = lensBreathingFromParaxial(paraxial);

  let mouldAmp = 0;
  let mouldCycles = 0;
  for (const s of surfaces) {
    if ((s.mouldRingAmplitudeUm ?? 0) > mouldAmp) {
      mouldAmp = s.mouldRingAmplitudeUm ?? 0;
      mouldCycles = s.mouldRingCycles ?? 6;
    }
  }

  if (surfaces.length === 0) {
    return {
      paraxial,
      transmission: 1,
      breathing: 0,
      vignettingStops: 0,
      catEye: { frontOffsetRatio: 0, frontRadiusRatio: 0, rearOffsetRatio: 0, rearRadiusRatio: 0 },
      swirl: 0,
      longitudinalSphericalMm: 0,
      sphericalRimStrength: 0,
      longitudinalChromaticMm: 0,
      lateralChromaticUm: 0,
      mouldRingAmplitudeUm: 0,
      mouldRingCycles: 0,
      rmsSpotRadiusMm: 0,
    };
  }

  const activeF = Math.max(paraxial.wideOpenFNumber, fNumber ?? prescription.fNumberRange[0]);
  const stopRadius = stopRadiusForFNumberMm(paraxial, activeF);
  const enpRadius = Math.min(paraxial.entrancePupilDiameterMm * 0.5, paraxial.effectiveFocalLengthMm / (2 * activeF));
  const sensorZ = paraxial.sensorZMm;

  const zParaxD = focusInterceptZMm(surfaces, enpRadius * 0.05, 587.56, sensorZ, paraxial.entrancePupilZMm) ?? sensorZ;
  const zMargD = focusInterceptZMm(surfaces, enpRadius * 0.92, 587.56, sensorZ, paraxial.entrancePupilZMm) ?? zParaxD;
  const lsaMm = zMargD - zParaxD;

  const zF = focusInterceptZMm(surfaces, enpRadius * 0.6, 486.13, sensorZ, paraxial.entrancePupilZMm) ?? zParaxD;
  const zC = focusInterceptZMm(surfaces, enpRadius * 0.6, 656.27, sensorZ, paraxial.entrancePupilZMm) ?? zParaxD;
  const lcaMm = zC - zF;

  const saScale = Math.max(0.05, paraxial.effectiveFocalLengthMm * 0.008);
  const sphericalRimStrength = Math.max(-1, Math.min(1, lsaMm / saScale));

  const halfDiagMm = 0.5 * Math.hypot(prescription.sensorWidthMm, prescription.sensorHeightMm);
  const fieldRad = Math.atan(halfDiagMm / Math.max(1, paraxial.effectiveFocalLengthMm));
  const sinF = Math.sin(fieldRad);
  const cosF = Math.cos(fieldRad);

  const gridN = 17;
  let onAxisCount = 0;
  let cornerCount = 0;
  let minUx = Infinity;
  let maxUx = -Infinity;
  let minUy = Infinity;
  let maxUy = -Infinity;
  let spotSumR2 = 0;
  let spotCount = 0;

  for (let iy = 0; iy < gridN; iy++) {
    const py = ((iy + 0.5) / gridN) * 2 - 1;
    for (let ix = 0; ix < gridN; ix++) {
      const px = ((ix + 0.5) / gridN) * 2 - 1;
      if (px * px + py * py > 1) continue;
      const ex = px * enpRadius;
      const ey = py * enpRadius;

      const hitOn = traceRayThroughLens(surfaces, ex, ey, paraxial.entrancePupilZMm - 50, 0, 0, 1, 587.56, stopRadius, sensorZ);
      if (hitOn.survived) {
        onAxisCount++;
        spotSumR2 += hitOn.sensorXMm * hitOn.sensorXMm + hitOn.sensorYMm * hitOn.sensorYMm;
        spotCount++;
      }

      const startZ = paraxial.entrancePupilZMm - 50;
      const startX = ex - 50 * (sinF / cosF);
      const hitOff = traceRayThroughLens(surfaces, startX, ey, startZ, sinF, 0, cosF, 587.56, stopRadius, sensorZ);
      if (hitOff.survived) {
        cornerCount++;
        if (px < minUx) minUx = px;
        if (px > maxUx) maxUx = px;
        if (py < minUy) minUy = py;
        if (py > maxUy) maxUy = py;
      }
    }
  }

  const rmsSpotRadiusMm = spotCount > 0 ? Math.sqrt(spotSumR2 / spotCount) : 0;
  const mechThroughput = onAxisCount > 0 ? cornerCount / onAxisCount : 1;
  const cos4 = Math.pow(cosF, 4);
  const totalThroughput = Math.max(0.05, mechThroughput * cos4);
  const vignettingStops = Math.max(0, -Math.log2(totalThroughput));

  let catEye: CatEyeGeometry = { frontOffsetRatio: 0, frontRadiusRatio: 0, rearOffsetRatio: 0, rearRadiusRatio: 0 };
  let swirl = 0;
  if (cornerCount > 0 && maxUx > minUx && maxUy > minUy) {
    const xSpan = Math.max(0.15, (maxUx - minUx) * 0.5);
    const ySpan = Math.max(0.15, (maxUy - minUy) * 0.5);
    if (xSpan < 0.96) {
      const yEdge = Math.max(xSpan + 0.05, Math.min(1.0, ySpan));
      const posX = Math.max(0.15, Math.min(0.98, maxUx));
      const negX = Math.max(0.15, Math.min(0.98, -minUx));
      const frontOff = Math.max(-0.95, Math.min(-0.08, (posX * posX - yEdge * yEdge) / (2 * posX)));
      const frontR = Math.max(0.65, posX - frontOff);
      const rearOff = Math.min(0.95, Math.max(0.08, -(negX * negX - yEdge * yEdge) / (2 * negX)));
      const rearR = Math.max(0.65, negX + rearOff);
      catEye = {
        frontOffsetRatio: frontOff,
        frontRadiusRatio: frontR,
        rearOffsetRatio: rearOff,
        rearRadiusRatio: rearR,
      };
      swirl = Math.max(0, Math.min(0.85, (ySpan - xSpan) * 0.9));
    }
  }

  const chiefStartZ = paraxial.entrancePupilZMm - 50;
  const chiefStartX = -50 * (sinF / cosF);
  const chiefF = traceRayThroughLens(surfaces, chiefStartX, 0, chiefStartZ, sinF, 0, cosF, 486.13, stopRadius, sensorZ);
  const chiefC = traceRayThroughLens(surfaces, chiefStartX, 0, chiefStartZ, sinF, 0, cosF, 656.27, stopRadius, sensorZ);
  const lateralChromaticUm = chiefF.survived && chiefC.survived ? Math.abs(chiefF.sensorXMm - chiefC.sensorXMm) * 1000 : 0;

  return {
    paraxial,
    transmission,
    breathing,
    vignettingStops,
    catEye,
    swirl,
    longitudinalSphericalMm: lsaMm,
    sphericalRimStrength,
    longitudinalChromaticMm: lcaMm,
    lateralChromaticUm,
    mouldRingAmplitudeUm: mouldAmp,
    mouldRingCycles: mouldCycles,
    rmsSpotRadiusMm,
  };
}
