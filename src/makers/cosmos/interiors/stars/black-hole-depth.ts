import { schwarzschildCurvaturePerM4 } from '../../../../core/physics/dynamics/holes/schwarzschild';
import { emptyInventory } from '../../../../universe/elements';
import type { DepthReading, InsideProfile } from '../records';

// source: Wald, General Relativity (1984), Schwarzschild vacuum. Kretschmann scalar 48 G² M²/(c⁴ r⁶).
export function schwarzschildDepth(profile: InsideProfile, depthM: number, radiusFromCenterM: number): DepthReading {
  const massParameterKg = profile.massKg;
  const regular = radiusFromCenterM > 0;
  const spacetime: NonNullable<DepthReading['spacetime']> = regular
    ? { kind: 'schwarzschild-vacuum', massParameterKg,
      curvaturePerM4: schwarzschildCurvaturePerM4(profile.shape.meanRadiusM, radiusFromCenterM) }
    : { kind: 'schwarzschild-singularity', massParameterKg };
  return {
    depthM,
    radiusFromCenterM,
    zoneName: regular ? 'Schwarzschild vacuum' : 'Schwarzschild singularity',
    matter: 'vacuum-horizon',
    phase: regular ? 'vacuum' : null,
    convection: 'stagnant',
    pressurePa: regular ? 0 : null,
    warmthK: null,
    densityKgM3: regular ? 0 : null,
    pullMs2: null,
    flowMs: 0,
    sameAllRound: true,
    elements: emptyInventory(),
    burning: 'none',
    nuclearPowerWKg: 0,
    electricalConductivitySm: 0,
    spacetime,
  };
}
