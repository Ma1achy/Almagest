// source: thin-wall pressure vessels, hoop force per unit length Pr for cylinders, Pr/2 for spheres.
export function hoopForceNPerM(pressurePa: number, radiusM: number, curvatureCount: number): number {
  return pressurePa * radiusM / curvatureCount;
}

// source: rotating ring, centripetal acceleration ω²r and tension per area ρgR.
export function spinRadS(gravityMS2: number, radiusM: number): number {
  return Math.sqrt(gravityMS2 / radiusM);
}

export function ringStressPa(densityKgM3: number, gravityMS2: number, radiusM: number): number {
  return densityKgM3 * gravityMS2 * radiusM;
}

export function ringLimitM(workingPa: number, densityKgM3: number, gravityMS2: number): number {
  return workingPa / (densityKgM3 * gravityMS2);
}

// source: principal moments of cylindrical shell plus two end discs by the parallel-axis theorem.
export function inertiaRatio(radiusM: number, lengthM: number, capToWallMass: number): number {
  const radius2 = radiusM * radiusM;
  const length2 = lengthM * lengthM;
  const axial = radius2 * (1.0 + capToWallMass / 2.0);
  const transverse = radius2 / 2.0 + length2 / 12.0 + capToWallMass * (radius2 + length2) / 4.0;
  return axial / transverse;
}

export function openLengthM(radiusM: number, axialRatio: number): number {
  return Math.sqrt(12.0 * radiusM * radiusM * (1.0 / axialRatio - 0.5));
}
