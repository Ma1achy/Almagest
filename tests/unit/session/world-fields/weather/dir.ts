import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

export function lonLatDir(lonDeg: number, latDeg: number): Vector3 {
  const lon = (lonDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}
