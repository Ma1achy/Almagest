import { log } from '../../../core/math/det';
import { each } from '../../../core/math/geometry/components';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Incident } from '../../../makers/shared/light/gives';
import { inWatts, type Channels } from './bands';
import type { LightRay } from './ray';

export interface SurfaceLight {
  address: string;
  emitterId?: number;
  distanceM: number;
  leavingNmgySr?: Vec3;
  emittedNmgySr?: Vec3;
  reflectedNmgySr?: Vec3;
  transmission: Vec3;
  path?: Incident['path'];
  motionPx?: readonly [number, number];
}

export function surface(ray: LightRay, channels: Channels, light: SurfaceLight) {
  const { address, emitterId, distanceM, leavingNmgySr, emittedNmgySr, reflectedNmgySr, transmission, motionPx, path } = light;
  const emittedWm2Sr: Vec3 = emittedNmgySr ? inWatts(channels, emittedNmgySr) : [0, 0, 0];
  const reflectedWm2Sr: Vec3 = reflectedNmgySr
    ? inWatts(channels, reflectedNmgySr)
    : leavingNmgySr ? inWatts(channels, leavingNmgySr) : [0, 0, 0];
  ray.add({ kind: 'surface', address, emitterId, distanceM, emittedWm2Sr, reflectedWm2Sr, transmission, motionPx });
  if (!path || !distanceM) return;
  // source: equivalent homogeneous optical depth of the measured air column and inversion of its formal solution.
  const scattered = inWatts(channels, path.scatteredNmgySr);
  const extinctionPerM = each(c => -log(Math.max(Number.MIN_VALUE, path.transmission[c]!)) / distanceM);
  const scatteringWm3Sr = each(c => scattered[c]! * (extinctionPerM[c]!
    ? extinctionPerM[c]! / (1 - path.transmission[c]!) : 1 / distanceM));
  ray.add({ kind: 'volume', address, fromM: 0, toM: distanceM, emissionWm3Sr: [0, 0, 0], scatteringWm3Sr, extinctionPerM, motionPx });
}
