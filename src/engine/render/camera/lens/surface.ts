import type { LensSurface } from './prescription';
import type { Vec3 } from './raytrace';

// source: lens/starburst.ts radial mould phase, cycles across squared clear radius. Height in mm and (1/r) dh/dr.
function mould(surface: LensSurface, radiusSquaredMm2: number, slope: boolean): number {
  const amplitudeMm = (surface.mouldRingAmplitudeUm ?? 0) * 1e-3;
  const frequency = 2 * Math.PI * (surface.mouldRingCycles ?? 0) / surface.semiDiameterMm ** 2;
  const phase = frequency * radiusSquaredMm2;
  return amplitudeMm * (slope ? -2 * frequency * Math.sin(phase) : Math.cos(phase));
}

export function surfaceSagZ(r2: number, surface: LensSurface): number {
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
  return surface.mouldRingAmplitudeUm ? z + mould(surface, r2, false) : z;
}

export function surfaceNormalAt(x: number, y: number, surface: LensSurface): Vec3 {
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
  if (surface.mouldRingAmplitudeUm) dzDrOverR += mould(surface, r2, true);
  const nx = -x * dzDrOverR;
  const ny = -y * dzDrOverR;
  const nz = 1;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  return { x: nx * invLen, y: ny * invLen, z: nz * invLen };
}

export function intersectSurface(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  zVertex: number,
  surface: LensSurface,
): { readonly t: number; readonly x: number; readonly y: number; readonly z: number } | undefined {
  const radius = surface.radiusMm;
  const isFlat = !Number.isFinite(radius) || Math.abs(radius) < 1e-6;
  const hasAsphere = (surface.conic ?? 0) !== 0 || (surface.asphereA4 ?? 0) !== 0 || (surface.asphereA6 ?? 0) !== 0;

  let t: number;
  if (isFlat) {
    if (Math.abs(dz) < 1e-12) return undefined;
    t = (zVertex - oz) / dz;
  } else {
    const cz = zVertex + radius;
    const ez = oz - cz;
    const b = ox * dx + oy * dy + ez * dz;
    const c = ox * ox + oy * oy + ez * ez - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return undefined;
    const sqrtDisc = Math.sqrt(disc);
    const t1 = -b - sqrtDisc;
    const t2 = -b + sqrtDisc;
    const z1 = oz + t1 * dz - zVertex;
    const z2 = oz + t2 * dz - zVertex;
    t = Math.abs(z1) <= Math.abs(z2) ? t1 : t2;
  }

  if (hasAsphere || surface.mouldRingAmplitudeUm) {
    for (let iter = 0; iter < 5; iter++) {
      const px = ox + t * dx;
      const py = oy + t * dy;
      const pz = oz + t * dz;
      const sag = surfaceSagZ(px * px + py * py, surface);
      if (!Number.isFinite(sag)) return undefined;
      const fVal = pz - (zVertex + sag);
      if (Math.abs(fVal) < 1e-9) break;
      const n = surfaceNormalAt(px, py, surface);
      const dfDt = n.x * dx + n.y * dy + n.z * dz;
      if (Math.abs(dfDt) < 1e-9) return undefined;
      t -= (fVal * n.z) / dfDt;
    }
  }

  const x = ox + t * dx;
  const y = oy + t * dy;
  const z = oz + t * dz;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return undefined;
  return { t, x, y, z };
}

export function interactSurface(
  dx: number,
  dy: number,
  dz: number,
  nx: number,
  ny: number,
  nz: number,
  nFrom: number,
  nTo: number,
  reflect: boolean,
): { readonly dx: number; readonly dy: number; readonly dz: number; readonly cosInc: number } | undefined {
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
  if (sinT2 >= 1) return undefined;
  const cosT = Math.sqrt(1 - sinT2);
  const k = eta * cosInc - cosT;
  const tx = eta * dx + k * fnx;
  const ty = eta * dy + k * fny;
  const tz = eta * dz + k * fnz;
  const inv = 1 / Math.hypot(tx, ty, tz);
  return { dx: tx * inv, dy: ty * inv, dz: tz * inv, cosInc };
}
