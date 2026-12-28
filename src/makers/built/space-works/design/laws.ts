import { irradianceWm2 } from '../../../../core/physics/light/stellar';
import { hoopForceNPerM, inertiaRatio as shellRatio, openLengthM, ringLimitM, ringStressPa, spinRadS } from '../../../../core/physics/dynamics/shell';
import { collectorAreaM2, faceFluxWm2, radiatorAreaM2 } from '../../../../core/physics/light/panels';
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
  type Kelvin,
  type Kilograms,
  type Metres,
  type Pascals,
  type Ratio,
  type SquareMetres,
  type Watts,
} from '../units';

// source: inverse-square stellar irradiance F = L / (4 * pi * r^2)
export function starFluxAtDistanceWm2(starLuminosityW: Watts, distanceM: Metres): number {
  const safeDistM = Math.max(1e6, distanceM);
  return irradianceWm2(starLuminosityW, safeDistM);
}

// source: src/makers/built/made/rust/src/base/budget.rs two-sided Stefan-Boltzmann radiator flux 2 * eps * sigma * (Trad^4 - Tsink^4)
export function solveRadiatorBalance(
  totalHeatInW: Watts,
  preferredRadiatorK: Kelvin,
  sinkTempK: Kelvin,
): Result<{ readonly areaM2: SquareMetres; readonly radiatorTempK: Kelvin; readonly heatOutW: Watts }, SpaceWorkFault> {
  if (totalHeatInW < 0 || !Number.isFinite(totalHeatInW)) {
    return failed({ kind: 'invalid-parameter', name: 'totalHeatInW', value: totalHeatInW });
  }
  const radiatorTempK = Math.max(preferredRadiatorK, sinkTempK + 28);
  const twoSidedFluxWm2 = 2 * faceFluxWm2(radiatorTempK, sinkTempK);
  if (twoSidedFluxWm2 <= 0) {
    return failed({ kind: 'sink-too-warm', radiatorK: radiatorTempK, sinkK: sinkTempK });
  }
  const areaM2 = radiatorAreaM2(totalHeatInW, radiatorTempK, sinkTempK);
  const heatOutW = areaM2 * twoSidedFluxWm2;
  return succeeded({ areaM2, radiatorTempK, heatOutW });
}

// source: src/makers/built/made/rust/src/base/budget.rs solar cell sizing with 0.85 eclipse battery efficiency and 0.88 ageing factor
export function solvePowerSupply(
  electricalLoadW: Watts,
  starFluxWm2: number,
  eclipseShare: Ratio,
  cellEfficiency: Ratio,
): {
  readonly useNuclearReactor: boolean;
  readonly collectorAreaM2: SquareMetres;
  readonly powerOutW: Watts;
  readonly reactorMassKg: Kilograms;
  readonly reactorThermalWasteW: Watts;
} {
  const shade = clampRange(eclipseShare, 0, 1);
  const efficiency = clampRange(cellEfficiency, 0.08, 0.6);
  const effectiveCellFluxWm2 = shade === 1 || starFluxWm2 <= 0 ? 0 : 1 / collectorAreaM2(1, starFluxWm2, shade, efficiency);
  if (effectiveCellFluxWm2 < 22) {
    const reactorThermalW = electricalLoadW * 3.0;
    const reactorWasteW = reactorThermalW - electricalLoadW;
    const reactorMassKg = Math.max(180, electricalLoadW / 420);
    return {
      useNuclearReactor: true,
      collectorAreaM2: 0,
      powerOutW: electricalLoadW,
      reactorMassKg,
      reactorThermalWasteW: reactorWasteW,
    };
  }
  const areaM2 = collectorAreaM2(electricalLoadW, starFluxWm2, shade, efficiency);
  return {
    useNuclearReactor: false,
    collectorAreaM2: areaM2,
    powerOutW: electricalLoadW,
    reactorMassKg: 0,
    reactorThermalWasteW: 0,
  };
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
    if (stronger.id !== material.id && stronger.workingStressPa > material.workingStressPa) {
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
