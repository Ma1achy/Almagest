import { mat3ToQuat } from '../../core/camera/state';
import type { Quat, Vector3 } from '../../core/matter/types';

const mirrored = (v: Vector3): Vector3 => [v[0], v[1], -v[2]];
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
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

export const turnTo = (up: Vector3, yawRad: number): Quat => {
  const l = Math.hypot(-up[1], up[0], 1 + up[2]), a = [-up[1] / l, up[0] / l, 0, (1 + up[2]) / l] as const, s = Math.sin(yawRad / 2), c = Math.cos(yawRad / 2);
  return [a[0] * c + a[1] * s, a[1] * c - a[0] * s, a[3] * s, a[3] * c];
};
