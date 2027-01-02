import { kerrBoundary } from '../../../core/physics/dynamics/holes/kerr';

export function ringOf(spin: number, gravityRadiusM: number) {
  const equator = Math.PI / 2;
  const left = kerrBoundary(spin, equator, Math.PI);
  const right = kerrBoundary(spin, equator, 0);
  return {
    progradeOrbitM: left.orbitM * gravityRadiusM, retrogradeOrbitM: right.orbitM * gravityRadiusM,
    equatorialWidthM: (right.x - left.x) * gravityRadiusM,
  };
}
