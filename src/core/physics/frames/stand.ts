import { cross, rotate, unit, unitOr, type Vector3 as Triple } from '../../math/vec';
import { mat3ToQuat } from './rotation';
import type { Quat, Vector3 } from '../matter/types';

export { rotate as turnBy, rotate as inFrame };

// source: local east, north, up coordinates, east at the poles by the zero meridian.
const poleZ: Vector3 = [0, 0, 1];
export function eastOf(up: Vector3, pole: Vector3 = poleZ): Triple {
  const east = cross(pole, up);
  if (east[0] || east[1] || east[2]) return unit(east);
  return unitOr(cross(poleZ, up), [0, 1, 0]);
}

export function eastNorth(up: Vector3, pole: Vector3 = poleZ): [Triple, Triple] {
  const east = eastOf(up, pole);
  return [east, cross(up, east)];
}

export function standing(up: Vector3, headingRad = 0): Quat {
  const [east, north] = eastNorth(up);
  const c = Math.cos(headingRad), s = Math.sin(headingRad);
  const x = (i: 0 | 1 | 2) => c * east[i] + s * north[i];
  const y = (i: 0 | 1 | 2) => c * north[i] - s * east[i];
  return mat3ToQuat([x(0), y(0), up[0], x(1), y(1), up[1], x(2), y(2), up[2]]);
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
