import { irradianceWm2 } from '../../../../core/physics/light/stellar';
import { hoopForceNPerM, inertiaRatio as shellRatio, openLengthM, ringLimitM, ringStressPa, spinRadS } from '../../../../core/physics/dynamics/shell';
export { solvePowerSupply, solveRadiatorBalance } from '../../kit/panels';
export { solvePressureHullWallM } from '../../kit/strain';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Inventory } from '../../../../universe/elements';
import type { SpaceWorkFault } from '../faults';
import {
  bestMaterialForTension,
  materialForWorkingStress,
  type StructuralMaterial,
} from './materials';
import type { SpinState } from './parts';
import {
  clampRange,
  type Kilograms,
  type Metres,
  type Pascals,
  type Ratio,
  type Watts,
} from '../units';

// source: inverse-square stellar irradiance F = L / (4 * pi * r^2)
export function starFluxAtDistanceWm2(starLuminosityW: Watts, distanceM: Metres): number {
  const safeDistM = Math.max(1e6, distanceM);
  return irradianceWm2(starLuminosityW, safeDistM);
}

// source: Johnson & Holbrow 1977, NASA SP-413: 4500 kg/m2 keeps a town as safe as Earth for life; the shares for shorter stays are OURS
export function requiredRadiationShieldColumnKgM2(
  crew: number,
  stayYears: number,
  magnetosphereProtected: boolean,
  radiationHardness: Ratio,
  medium: 'air' | 'water',
  waterDepthM: Metres,
  material: StructuralMaterial,
): number {
  if (crew <= 0) return 0;
  const baseColumn = magnetosphereProtected
    ? 45 + 90 * Math.min(1, stayYears / 5)
    : 320 + 4180 * Math.min(1, Math.sqrt(stayYears / 10));
  const biologicalFactor = clampRange(1.15 - 0.65 * radiationHardness, 0.3, 1.15);
  const waterCreditKgM2 = medium === 'water' ? Math.min(baseColumn * 0.85, waterDepthM * 1000 * 0.6) : 0;
  const netColumn = Math.max(0, baseColumn * biologicalFactor - waterCreditKgM2);
  return netColumn / Math.max(0.4, material.shieldEffectiveness);
}

export interface SolvedSpinRing {
  readonly state: SpinState;
  readonly wallThicknessM: Metres;
  readonly shellMassKg: Kilograms;
  readonly material: StructuralMaterial;
  readonly mendedNotes: readonly string[];
}

// source: rotating cylinder hoop stress sigma = rho * g * R + (P + m_floor * g) * R / t and Euler free-spin major-axis stability Iz / Ix > 1.05
export function solveSpinHabitatLaw(
  requestedRadiusM: Metres,
  requestedLengthM: Metres,
  targetGravityMs2: number,
  pressurePa: Pascals,
  floorLoadKgM2: number,
  pairedCounterRotating: boolean,
  preferredMaterial: StructuralMaterial,
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
): Result<SolvedSpinRing, SpaceWorkFault> {
  if (targetGravityMs2 <= 0.02 || requestedRadiusM <= 0) {
    return failed({ kind: 'invalid-parameter', name: 'spinRadiusM', value: requestedRadiusM });
  }
  const mended: string[] = [];
  let radiusM = requestedRadiusM;
  // source: Globus & Hall 2017, NSS Space Settlement Journal: people get used to 4 turns a minute; R >= g / omega^2
  const maxComfortOmega = (4 * 2 * Math.PI) / 60;
  const minComfortRadiusM = targetGravityMs2 / (maxComfortOmega * maxComfortOmega);
  if (radiusM < minComfortRadiusM) {
    radiusM = minComfortRadiusM;
    mended.push(`raised spin radius from ${Math.round(requestedRadiusM)} m to ${Math.round(radiusM)} m to keep turn rate at 4 rpm`);
  }

  let material = preferredMaterial;
  let ownWeightStressPa = ringStressPa(material.densityKgM3, targetGravityMs2, radiusM);
  if (ownWeightStressPa >= 0.88 * material.workingStressPa) {
    const stronger = materialForWorkingStress(
      ownWeightStressPa * 1.35,
      9000,
      techLevel,
      elements,
      allowImagined,
    ) ?? bestMaterialForTension(techLevel, elements, allowImagined);
    if (stronger && stronger.id !== material.id && stronger.workingStressPa > material.workingStressPa) {
      mended.push(`upgraded spin-ring material from ${material.id} to ${stronger.id} for hoop stress`);
      material = stronger;
      ownWeightStressPa = ringStressPa(material.densityKgM3, targetGravityMs2, radiusM);
    }
  }

  const limitRadiusM = ringLimitM(0.88 * material.workingStressPa, material.densityKgM3, targetGravityMs2);
  if (ownWeightStressPa >= 0.92 * material.workingStressPa) {
    return failed({
      kind: 'material-tears-under-spin',
      radiusM,
      limitRadiusM,
      materialId: material.id,
      neededStrengthPa: ownWeightStressPa * 1.25,
    });
  }

  let lengthM = Math.max(4, requestedLengthM);
  // source: thin cylindrical shell principal moments Iz = M R^2, Ix = M (R^2 / 2 + L^2 / 12) -> Iz / Ix = 1 / (0.5 + (L/R)^2 / 12)
  let inertiaRatio = shellRatio(radiusM, lengthM, 0);
  let paired = pairedCounterRotating;
  if (!paired && inertiaRatio < 1.05) {
    if (lengthM <= 3.2 * radiusM) {
      const safeLengthM = openLengthM(radiusM, 1.08);
      mended.push(`shortened single spin drum from ${Math.round(lengthM)} m to ${Math.round(safeLengthM)} m so Iz/Ix >= 1.08`);
      lengthM = safeLengthM;
      inertiaRatio = shellRatio(radiusM, lengthM, 0);
    } else {
      paired = true;
      mended.push('paired long cylinder with counter-rotating twin so net angular momentum stays stable');
    }
  }
  if (!paired && inertiaRatio < 1.02) {
    return failed({ kind: 'spin-unstable', inertiaRatio, radiusM, lengthM });
  }

  const remainingStressPa = Math.max(1e5, 0.98 * material.workingStressPa - ownWeightStressPa);
  const radialPressurePa = pressurePa + floorLoadKgM2 * targetGravityMs2;
  const tensionNPerM = hoopForceNPerM(radialPressurePa, radiusM, 1);
  const wallThicknessM = Math.max(0.004, tensionNPerM / remainingStressPa);
  const hoopStressPa = ownWeightStressPa + tensionNPerM / wallThicknessM;
  const drumCount = paired ? 2 : 1;
  const lateralAreaM2 = 2 * Math.PI * radiusM * lengthM;
  const endCapAreaM2 = 2 * Math.PI * radiusM * radiusM;
  const shellMassKg = drumCount * (lateralAreaM2 + 0.65 * endCapAreaM2) * wallThicknessM * material.densityKgM3;
  const omegaRadS = spinRadS(targetGravityMs2, radiusM);

  return succeeded({
    state: {
      radiusM,
      lengthM,
      omegaRadS,
      rimGravityMs2: targetGravityMs2,
      pairedCounterRotating: paired,
      inertiaRatioIzIx: inertiaRatio,
      hoopStressPa,
      materialLimitPa: material.workingStressPa,
    },
    wallThicknessM,
    shellMassKg,
    material,
    mendedNotes: mended,
  });
}
