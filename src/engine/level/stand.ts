/**
 * How a thing's own axes lie in a frame. A thing is made on right-handed axes; the frames of the scene are left-handed (core/camera/frames.ts, engine/worlds/scene.ts). The one
 * mirror between them is here, so that a screw stays a screw and writing can be read: no kind and no shader sees it.
 */
import { mat3ToQuat } from '../../core/camera/state';
import type { Quat } from '../kind';
import type { V3 } from '../../core/matter/types';

const mirrored = (v: V3): V3 => [v[0], v[1], -v[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
export const turnBy = (q: Quat, v: V3): V3 => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};

/** A direction on the thing's axes, on the frame's. */
export const inFrame = (turn: Quat, v: V3): V3 => mirrored(turnBy(turn, v));

/** The turn that puts a thing's z along `up`, a unit vector of the frame. `heading`, radians, turns it about that, anticlockwise from above; 0 is a fixed way at each place, not north. */
export function standing(up: V3, heading = 0): Quat {
  const e0 = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up)), n0 = cross(e0, up), c = Math.cos(heading), s = Math.sin(heading);
  const x = mirrored([0, 1, 2].map(i => c * e0[i]! + s * n0[i]!) as unknown as V3), y = mirrored([0, 1, 2].map(i => c * n0[i]! - s * e0[i]!) as unknown as V3), z = mirrored(up);
  return mat3ToQuat([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]);
}

/** The turn that leans z over to `up`, a unit vector on the same axes, after a turn by `yaw`, radians, about it. */
export const turnTo = (up: V3, yaw: number): Quat => {
  // First about z, then z leaned over to `up`.
  const l = Math.hypot(-up[1], up[0], 1 + up[2]), a = [-up[1] / l, up[0] / l, 0, (1 + up[2]) / l] as const, s = Math.sin(yaw / 2), c = Math.cos(yaw / 2);
  return [a[0] * c + a[1] * s, a[1] * c - a[0] * s, a[3] * s, a[3] * c];
};
