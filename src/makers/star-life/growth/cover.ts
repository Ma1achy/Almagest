import { ASTROPHAGE_CELL, PHYSICS, cellCountForCover, shellHeatW } from '../constants';
import { clampRange, smoothStep, unitDraw } from '../random';
import type { Vec3 } from './surface-noise';

// source: the owner's wish, "most of the dimming comes from them being in the orbital plane? And acting like sunspots"; widths and strengths are ours
const BELT_QUADRATURE_STEPS = 64;

function rawOrbitalBeltShape(sinLat: number, coverMean: number): number {
  const spread = 0.22 + 0.95 * smoothStep(0.08, 0.45, coverMean);
  const globalFloor = 0.06 + 0.88 * smoothStep(0.18, 0.55, coverMean);
  return globalFloor + (1 - globalFloor) * Math.exp(-((sinLat / spread) ** 2));
}

export function orbitalBeltFactorAt(sinLatitude: number, coverMean: number): number {
  if (coverMean <= 0) return 0;
  let integral = 0;
  for (let i = 0; i < BELT_QUADRATURE_STEPS; i++) {
    const z = -1 + 2 * (i + 0.5) / BELT_QUADRATURE_STEPS;
    integral += rawOrbitalBeltShape(z, coverMean) / BELT_QUADRATURE_STEPS;
  }
  return rawOrbitalBeltShape(clampRange(sinLatitude, -1, 1), coverMean) / Math.max(integral, 1e-12);
}

// source: sunspot-like active-region clumping in the belt with zero azimuthal mean so spherical mean cover is preserved exactly.
export function spotGroupFactorAt(
  directionOnStar: Vec3,
  coverMean: number,
  rotationTurn01: number,
  seed: number,
): number {
  if (coverMean <= 0) return 0;
  const sinLat = clampRange(directionOnStar[2], -1, 1);
  const belt = orbitalBeltFactorAt(sinLat, coverMean);
  const lon = Math.atan2(directionOnStar[1], directionOnStar[0]) - 2 * Math.PI * rotationTurn01;
  const phase1 = 2 * Math.PI * unitDraw(seed, 71);
  const phase2 = 2 * Math.PI * unitDraw(seed, 72);
  const phase3 = 2 * Math.PI * unitDraw(seed, 73);
  const shear = 0.45 * sinLat * sinLat;
  const clumpingStrength = 0.34 * (1 - smoothStep(0.15, 0.42, coverMean));
  const azMod =
    1 +
    clumpingStrength *
      (0.55 * Math.cos(lon + phase1 + shear) +
        0.30 * Math.cos(2 * (lon + phase2 - shear)) +
        0.15 * Math.cos(3 * lon + phase3));
  return belt * azMod;
}

export function coverAtPlace(
  directionOnStar: Vec3,
  coverMean: number,
  rotationTurn01 = 0,
  seed = 1,
): number {
  if (coverMean <= 0) return 0;
  const factor = spotGroupFactorAt(directionOnStar, coverMean, rotationTurn01, seed);
  return clampRange(coverMean * factor, 0, 0.995);
}

// source: Eddington limb-darkened disc integral I(mu) ~ 0.4 + 0.6 mu over visible hemisphere n . viewDir > 0.
const DISC_FIBONACCI_POINTS = 320;

export function seenCoverFromDirection(
  observerDirection: Vec3,
  coverMean: number,
  rotationTurn01 = 0,
  seed = 1,
): number {
  if (coverMean <= 0) return 0;
  const norm = Math.max(Math.hypot(observerDirection[0], observerDirection[1], observerDirection[2]), 1e-12);
  const vx = observerDirection[0] / norm;
  const vy = observerDirection[1] / norm;
  const vz = observerDirection[2] / norm;
  let weightedCover = 0;
  let totalWeight = 0;
  for (let i = 0; i < DISC_FIBONACCI_POINTS; i++) {
    const nz = 1 - 2 * (i + 0.5) / DISC_FIBONACCI_POINTS;
    const az = Math.PI * (1 + Math.sqrt(5)) * (i + 0.5);
    const ring = Math.sqrt(1 - nz * nz);
    const nx = ring * Math.cos(az);
    const ny = ring * Math.sin(az);
    const mu = nx * vx + ny * vy + nz * vz;
    if (mu <= 0) continue;
    const limbWeight = mu * (0.4 + 0.6 * mu);
    weightedCover += limbWeight * coverAtPlace([nx, ny, nz], coverMean, rotationTurn01, seed);
    totalWeight += limbWeight;
  }
  return totalWeight > 0 ? weightedCover / totalWeight : coverMean;
}

export interface StarLifeEnergyBudget {
  readonly lightLostW: number;
  readonly shellHeatOutwardW: number;
  readonly petrovaLinePowerW: number;
  readonly netPowerStoredW: number;
  readonly massGainedKgPerS: number;
}

export function energyBudgetOf(starLuminosityW: number, starRadiusM: number, coverMean: number, petrovaLinePowerW: number): StarLifeEnergyBudget {
  const lightLostW = starLuminosityW * coverMean;
  const shellHeatOutwardW = 0.5 * cellCountForCover(coverMean, starRadiusM, ASTROPHAGE_CELL) * shellHeatW(ASTROPHAGE_CELL);
  const netPowerStoredW = lightLostW - shellHeatOutwardW - petrovaLinePowerW;
  return { lightLostW, shellHeatOutwardW, petrovaLinePowerW, netPowerStoredW, massGainedKgPerS: netPowerStoredW / PHYSICS.speedOfLightMps ** 2 };
}
