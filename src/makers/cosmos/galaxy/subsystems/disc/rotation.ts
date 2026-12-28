import { mat3ToQuat } from '../../../../../core/physics/frames/rotation';

export function wrapAnglePi(a: number): number {
  return ((((a + Math.PI) % (2.0 * Math.PI)) + 2.0 * Math.PI) % (2.0 * Math.PI)) - Math.PI;
}

export function boxMullerF32(u1: number, u2: number): number {
  const r = Math.sqrt(-2.0 * Math.log(Math.max(u1, 1e-7)));
  return r * Math.cos(2.0 * Math.PI * u2);
}

export function quatFromTangentAndNormal(
  tx: number,
  ty: number,
  tz: number,
  uzx = 0,
  uzy = 0,
  uzz = 1,
): [number, number, number, number] {
  const tn = Math.max(Math.hypot(tx, ty, tz), 1e-8);
  const x0 = tx / tn;
  const x1 = ty / tn;
  const x2 = tz / tn;

  const dotXZ = x0 * uzx + x1 * uzy + x2 * uzz;
  let z0 = uzx - dotXZ * x0;
  let z1 = uzy - dotXZ * x1;
  let z2 = uzz - dotXZ * x2;
  const zn = Math.hypot(z0, z1, z2);
  if (zn < 1e-5) {
    z0 = 0;
    z1 = 0;
    z2 = 1;
  } else {
    z0 /= zn;
    z1 /= zn;
    z2 /= zn;
  }
  const y0 = z1 * x2 - z2 * x1;
  const y1 = z2 * x0 - z0 * x2;
  const y2 = z0 * x1 - z1 * x0;

  return mat3ToQuat([x0, y0, z0, x1, y1, z1, x2, y2, z2]);
}
