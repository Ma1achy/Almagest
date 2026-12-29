import { cross, unit } from '../../math/vec';
import { mat3ToQuat } from './rotation';
import type { Quat, Vector3 } from '../matter/types';

const mirrored = (v: Vector3): Vector3 => [v[0], v[1], -v[2]];

export const turnBy = (q: Quat, v: Vector3): Vector3 => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};

export const inFrame = (turn: Quat, v: Vector3): Vector3 => mirrored(turnBy(turn, v));

export function standing(up: Vector3, headingRad = 0): Quat {
  const e0 = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up)), n0 = cross(e0, up), c = Math.cos(headingRad), s = Math.sin(headingRad);
  const east = (i: 0 | 1 | 2) => c * e0[i] + s * n0[i];
  const north = (i: 0 | 1 | 2) => c * n0[i] - s * e0[i];
  const x = mirrored([east(0), east(1), east(2)]);
  const y = mirrored([north(0), north(1), north(2)]);
  const z = mirrored(up);
  return mat3ToQuat([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]);
}

export function turnTo([x, y, z]: Vector3, yawRad: number): Quat {
  const sideways = Math.hypot(x, y);
  const halfTilt = Math.atan2(sideways, z) / 2;
  const tilt = Math.sin(halfTilt), w = Math.cos(halfTilt);
  const a = sideways === 0 ? tilt : -y / sideways * tilt;
  const b = sideways === 0 ? 0 : x / sideways * tilt;
  const s = Math.sin(yawRad / 2), c = Math.cos(yawRad / 2);
  return [a * c + b * s, b * c - a * s, w * s, w * c];
}
