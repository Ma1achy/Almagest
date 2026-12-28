import { VolumeKind } from '../../types';
import { SplatArchetype } from '../../types';
import type { Vec3, Mat3 } from './map';

// source: Hamilton quaternion [x, y, z, w] to row-major rotation.
export function quatToMat3(qx: number, qy: number, qz: number, qw: number, out: Mat3): Mat3 {
  const l = Math.hypot(qx, qy, qz, qw) || 1;
  const x = qx / l, y = qy / l, z = qz / l, w = qw / l;
  out[0] = 1 - 2 * (y * y + z * z); out[1] = 2 * (x * y - w * z); out[2] = 2 * (x * z + w * y);
  out[3] = 2 * (x * y + w * z); out[4] = 1 - 2 * (x * x + z * z); out[5] = 2 * (y * z - w * x);
  out[6] = 2 * (x * z - w * y); out[7] = 2 * (y * z + w * x); out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

// source: Row-major rotation to Hamilton quaternion [x, y, z, w].
export function mat3ToQuatXyzw(m: Mat3): [number, number, number, number] {
  const m00 = m[0]!, m01 = m[1]!, m02 = m[2]!;
  const m10 = m[3]!, m11 = m[4]!, m12 = m[5]!;
  const m20 = m[6]!, m21 = m[7]!, m22 = m[8]!;
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

export const DEFORM_SIGMA_MIN = 0.5;
export const DEFORM_SIGMA_MAX = 3.0;
export const DEFORM_ANISOTROPY_MAX = 3.0;

export function isConvected(archetype: number): boolean {
  return (
    archetype === SplatArchetype.HII_NEBULA ||
    archetype === VolumeKind.CLUSTER ||
    archetype === SplatArchetype.POINT_STAR
  );
}

// source: Gram–Schmidt on the two largest axes after transport by J / scale.
export function convectAxes(J: Mat3, Rq: Mat3, sx: number, sy: number, sz: number, out: Mat3): boolean {
  const s = [sx, sy, sz];
  const k1 = s[0]! >= s[1]! ? (s[0]! >= s[2]! ? 0 : 2) : s[1]! >= s[2]! ? 1 : 2;
  const r1 = (k1 + 1) % 3;
  const r2 = (k1 + 2) % 3;
  const k2 = s[r1]! >= s[r2]! ? r1 : r2;
  const k3 = 3 - k1 - k2;
  const push = (k: number): Vec3 => [
    J[0]! * Rq[k]! + J[1]! * Rq[3 + k]! + J[2]! * Rq[6 + k]!,
    J[3]! * Rq[k]! + J[4]! * Rq[3 + k]! + J[5]! * Rq[6 + k]!,
    J[6]! * Rq[k]! + J[7]! * Rq[3 + k]! + J[8]! * Rq[6 + k]!,
  ];
  const u = push(k1);
  const lu = Math.hypot(u[0], u[1], u[2]);
  if (!(lu > 1e-12)) return false;
  for (let a = 0; a < 3; a++) u[a] = u[a]! / lu;
  const v = push(k2);
  const d = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
  for (let a = 0; a < 3; a++) v[a] = v[a]! - d * u[a]!;
  const lv = Math.hypot(v[0], v[1], v[2]);
  if (!(lv > 1e-9 * lu)) return false;
  for (let a = 0; a < 3; a++) v[a] = v[a]! / lv;
  const parity = (k2 - k1 + 3) % 3 === 1 ? 1 : -1;
  const w: Vec3 = [
    parity * (u[1] * v[2] - u[2] * v[1]),
    parity * (u[2] * v[0] - u[0] * v[2]),
    parity * (u[0] * v[1] - u[1] * v[0]),
  ];
  for (let a = 0; a < 3; a++) {
    out[a * 3 + k1] = u[a]!;
    out[a * 3 + k2] = v[a]!;
    out[a * 3 + k3] = w[a]!;
  }
  return true;
}
