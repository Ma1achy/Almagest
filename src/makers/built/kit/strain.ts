import type { Metres, Pascals } from '../space-works/units';
import type { StructuralMaterial } from '../space-works/design/materials';
import { hoopForceNPerM } from '../../../core/physics/dynamics/shell';

// source: Zoelly's elastic buckling pressure for a complete spherical shell.
export function bucklingPa(youngPa: number, poisson: number, wallM: number, radiusM: number) {
  return 2 * youngPa * (wallM / radiusM) ** 2 / Math.sqrt(3 * (1 - poisson ** 2));
}

// source: direct stress on a loaded section, including a one metre strip of pressure shell.
export const stressPa = (loadN: number, sectionM2: number) => loadN / sectionM2;

export function shellStressPa(pressurePa: number, radiusM: number, spherical: boolean, wallM: number) {
  return stressPa(hoopForceNPerM(pressurePa, radiusM, spherical ? 2 : 1), wallM);
}

// source: space-works habitat and truss joint design, minimum section and 1.8 load factor.
export function jointRating(loadN: number, workingStressPa: number, minimumM2: number, minimumN = 0) {
  return { loadN, capacityN: Math.max(minimumN, workingStressPa * minimumM2, loadN * 1.8) };
}

// source: centripetal acceleration scales with the square of angular speed.
export function rimGravityMS2(designMS2: number, speedRadS: number, designRadS: number) {
  const share = speedRadS / designRadS;
  return designMS2 * share * share;
}

// source: thin-walled cylinder / sphere hoop stress sigma = P * r / t (sphere P * r / (2 t)), minimum gauge 2.5 mm for micrometeoroid puncture
export function solvePressureHullWallM(
  pressurePa: Pascals,
  radiusM: Metres,
  spherical: boolean,
  material: StructuralMaterial,
): Metres {
  const tensionNPerM = hoopForceNPerM(Math.max(0, pressurePa), Math.max(0.5, radiusM), spherical ? 2 : 1);
  const stressWallM = tensionNPerM / material.workingStressPa;
  return Math.max(0.0025, stressWallM);
}
