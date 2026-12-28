import { ASTROPHAGE_CELL, DRIVE_GRIP, PHYSICS, coatMassKg, crossingFlight, planckRadiance } from './constants';
import { clampRange, smoothStep } from './random';
import type { Vec3 } from './growth/surface-noise';

export interface NumberRange { readonly min: number; readonly max: number; readonly unit: string }
export interface Measured<K extends string = string> { readonly id: string; readonly name: string; readonly credit: string; readonly numbers: Readonly<Record<K, number>> }

// source: owner's brief part 3: naked plasma ancestors in chromosphere/coronal rain over spots and prominence feet (1..3 Gyr evolution).
export type AncestorNumberKey =
  | 'lengthKm'
  | 'helixRadiusKm'
  | 'turns'
  | 'plasmaTemperatureK'
  | 'fieldStrengthG'
  | 'splitSeparation01'
  | 'carbonCageShare01'
  | 'hAlphaLineShare01';

export type AncestorPartKey = 'helix' | 'plasma' | 'cage';
export type AncestorDesign = Measured<AncestorNumberKey>;

export const ANCESTOR_RANGES: Readonly<Record<AncestorNumberKey, NumberRange>> = {
  lengthKm: { min: 15, max: 4500, unit: 'km' },
  helixRadiusKm: { min: 0.4, max: 180, unit: 'km' },
  turns: { min: 1.5, max: 28, unit: 'turns' },
  plasmaTemperatureK: { min: 3200, max: 28000, unit: 'K' },
  fieldStrengthG: { min: 8, max: 1800, unit: 'G' },
  splitSeparation01: { min: 0, max: 1, unit: 'ratio' },
  carbonCageShare01: { min: 0, max: 0.95, unit: 'ratio' },
  hAlphaLineShare01: { min: 0.1, max: 0.95, unit: 'ratio' },
};

export const ANCESTOR_PARTS: Readonly<Record<AncestorPartKey, readonly AncestorNumberKey[]>> = {
  helix: ['lengthKm', 'helixRadiusKm', 'turns', 'splitSeparation01'],
  plasma: ['plasmaTemperatureK', 'fieldStrengthG', 'hAlphaLineShare01'],
  cage: ['carbonCageShare01'],
};

const OWNER_CREDIT = 'The plasma variant is the owner\'s; Astrophage is Andy Weir\'s, Project Hail Mary';

export const ANCESTOR_DESIGNS: readonly AncestorDesign[] = [
  {
    id: 'loose-whirl',
    name: 'Loose chromospheric plasma whirl',
    credit: OWNER_CREDIT,
    numbers: {
      lengthKm: 1400,
      helixRadiusKm: 65,
      turns: 3.2,
      plasmaTemperatureK: 14500,
      fieldStrengthG: 35,
      splitSeparation01: 0,
      carbonCageShare01: 0,
      hAlphaLineShare01: 0.82,
    },
  },
  {
    id: 'wound-helix',
    name: 'Self-sustaining magnetic plasma helix',
    credit: OWNER_CREDIT,
    numbers: {
      lengthKm: 820,
      helixRadiusKm: 24,
      turns: 11.5,
      plasmaTemperatureK: 11200,
      fieldStrengthG: 140,
      splitSeparation01: 0.08,
      carbonCageShare01: 0,
      hAlphaLineShare01: 0.76,
    },
  },
  {
    id: 'splitting-helix',
    name: 'Bifurcating double plasma helix',
    credit: OWNER_CREDIT,
    numbers: {
      lengthKm: 460,
      helixRadiusKm: 14,
      turns: 16,
      plasmaTemperatureK: 9600,
      fieldStrengthG: 310,
      splitSeparation01: 0.64,
      carbonCageShare01: 0.05,
      hAlphaLineShare01: 0.70,
    },
  },
  {
    id: 'soot-caged-helix',
    name: 'Half-caged carbon-condensation helix over cool spot rain',
    credit: OWNER_CREDIT,
    numbers: {
      lengthKm: 95,
      helixRadiusKm: 3.5,
      turns: 21,
      plasmaTemperatureK: 4100,
      fieldStrengthG: 880,
      splitSeparation01: 0.30,
      carbonCageShare01: 0.62,
      hAlphaLineShare01: 0.38,
    },
  },
];

export interface GrownAncestorHelix {
  readonly primarySpineKm: readonly Vec3[];
  readonly daughterSpineKm: readonly Vec3[];
  readonly continuumRadianceHAlpha: number;
  readonly stormSurvivalProbability01: number;
  readonly canLeaveStar: false;
}

export function growAncestorHelix(design: AncestorDesign, samples = 48): GrownAncestorHelix {
  const n = design.numbers;
  const primarySpineKm: Vec3[] = [];
  const daughterSpineKm: Vec3[] = [];
  const count = Math.max(8, samples);
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const archZ = Math.sin(Math.PI * u) * n.lengthKm * 0.28;
    const alongX = (u - 0.5) * n.lengthKm;
    const phase = 2 * Math.PI * n.turns * u;
    const sep = n.splitSeparation01 * n.helixRadiusKm * 1.3 * Math.sin(Math.PI * u);
    primarySpineKm.push([
      alongX,
      n.helixRadiusKm * Math.cos(phase) - sep,
      archZ + n.helixRadiusKm * Math.sin(phase),
    ]);
    daughterSpineKm.push([
      alongX,
      n.helixRadiusKm * Math.cos(phase + Math.PI * n.splitSeparation01) + sep,
      archZ + n.helixRadiusKm * Math.sin(phase + Math.PI * n.splitSeparation01),
    ]);
  }
  const visibleContinuum = planckRadiance(0.65628e-6, n.plasmaTemperatureK) * (1 - n.carbonCageShare01);
  const continuumRadianceHAlpha = visibleContinuum * (1 + 4.5 * n.hAlphaLineShare01);
  const stormSurvivalProbability01 = clampRange(0.08 + 0.88 * smoothStep(0, 0.9, n.carbonCageShare01), 0, 1);
  return {
    primarySpineKm,
    daughterSpineKm,
    continuumRadianceHAlpha,
    stormSurvivalProbability01,
    canLeaveStar: false,
  };
}

// source: owner's brief part 3: shelled organism designs — two-core gravid carrier and thermal-only slow drifter (~5 yr for 0.72 au, ~4,000 yr for 8 ly).
export type ShelledOrganismKey =
  | 'shellRadiusUm'
  | 'coatThicknessNm'
  | 'coresInShell'
  | 'storeCapacityJ'
  | 'shellTemperatureK'
  | 'aftThermalDeltaK'
  | 'driveLineWavelengthUm'
  | 'driveLineShare01'
  | 'driveAccelerationMps2'
  | 'co2LureShortUm'
  | 'co2LureLongUm';

export type ShelledOrganismPart = 'shell' | 'cores' | 'store' | 'drive' | 'steering';
export type ShelledOrganismDesign = Measured<ShelledOrganismKey>;

export const SHELLED_RANGES: Readonly<Record<ShelledOrganismKey, NumberRange>> = {
  shellRadiusUm: { min: 2, max: 18, unit: 'um' },
  coatThicknessNm: { min: 35, max: 320, unit: 'nm' },
  coresInShell: { min: 1, max: 2, unit: 'count' },
  storeCapacityJ: { min: 2e4, max: 3e6, unit: 'J' },
  shellTemperatureK: { min: 290, max: 460, unit: 'K' },
  aftThermalDeltaK: { min: 0, max: 140, unit: 'K' },
  driveLineWavelengthUm: { min: 12, max: 45, unit: 'um' },
  driveLineShare01: { min: 0, max: 1, unit: 'ratio' },
  driveAccelerationMps2: { min: 1e-6, max: 30, unit: 'm/s2' },
  co2LureShortUm: { min: PHYSICS.co2BandShortUm, max: PHYSICS.co2BandShortUm, unit: 'um' },
  co2LureLongUm: { min: PHYSICS.co2BandLongUm, max: PHYSICS.co2BandLongUm, unit: 'um' },
};

export const SHELLED_PARTS: Readonly<Record<ShelledOrganismPart, readonly ShelledOrganismKey[]>> = {
  shell: ['shellRadiusUm', 'coatThicknessNm', 'shellTemperatureK'],
  cores: ['coresInShell'],
  store: ['storeCapacityJ'],
  drive: ['driveLineWavelengthUm', 'driveLineShare01', 'driveAccelerationMps2', 'aftThermalDeltaK'],
  steering: ['co2LureShortUm', 'co2LureLongUm'],
};

function makeShelledDesign(
  id: string,
  name: string,
  credit: string,
  overrides: Partial<Record<ShelledOrganismKey, number>>,
): ShelledOrganismDesign {
  return {
    id,
    name,
    credit,
    numbers: {
      shellRadiusUm: ASTROPHAGE_CELL.radiusM * 1e6,
      coatThicknessNm: ASTROPHAGE_CELL.coatThicknessM * 1e9,
      coresInShell: 2,
      storeCapacityJ: ASTROPHAGE_CELL.storeJ,
      shellTemperatureK: ASTROPHAGE_CELL.shellTemperatureK,
      aftThermalDeltaK: 0,
      driveLineWavelengthUm: ASTROPHAGE_CELL.driveLineWavelengthM * 1e6,
      driveLineShare01: 1,
      driveAccelerationMps2: 10,
      co2LureShortUm: PHYSICS.co2BandShortUm,
      co2LureLongUm: PHYSICS.co2BandLongUm,
      ...overrides,
    },
  };
}

export const TWO_CORE_CARRIER_DESIGN: ShelledOrganismDesign = makeShelledDesign(
  'astrophage-two-core-carrier',
  'Astrophage, two cores in one shell',
  OWNER_CREDIT,
  {},
);

export const THERMAL_DRIFTER_DESIGN: ShelledOrganismDesign = makeShelledDesign(
  'thermal-drifter',
  'The slow kind, on heat alone',
  OWNER_CREDIT,
  {
    aftThermalDeltaK: 118,
    driveLineShare01: 0,
    driveAccelerationMps2: 1.82e-5,
  },
);

export interface TwoCoreNurseryStep {
  readonly progress01: number;
  readonly coresInParentShell: number;
  readonly daughterShellClosure01: number;
  readonly carbonDepositedKg: number;
  readonly oxygenFreedKg: number;
  readonly wholeDaughterReady: boolean;
}

export function evaluateTwoCoreNurseryStep(
  design: ShelledOrganismDesign,
  nurseryProgress01: number,
): TwoCoreNurseryStep {
  const progress = clampRange(nurseryProgress01, 0, 1);
  const fullShellKg =
    4 * Math.PI * (design.numbers.shellRadiusUm * 1e-6) ** 2 * (design.numbers.coatThicknessNm * 1e-9) * ASTROPHAGE_CELL.coatDensityKgM3;
  const daughterShellClosure01 = smoothStep(0.08, 0.96, progress);
  const carbonDepositedKg = fullShellKg * daughterShellClosure01;
  const oxygenFreedKg = carbonDepositedKg * (32 / 12);
  const wholeDaughterReady = design.numbers.coresInShell >= 1.5 && daughterShellClosure01 >= 0.99;
  return {
    progress01: progress,
    coresInParentShell: wholeDaughterReady ? 1 : design.numbers.coresInShell,
    daughterShellClosure01,
    carbonDepositedKg,
    oxygenFreedKg,
    wholeDaughterReady,
  };
}

export interface ThermalVoyageSummary {
  readonly distanceM: number;
  readonly thermalAsymmetryPowerW: number;
  readonly meanMassKg: number;
  readonly accelerationMps2: number;
  readonly durationYears: number;
  readonly peakSpeedOverC: number;
  readonly hasNarrowDriveLine: boolean;
  readonly thermalPeakWavelengthUm: number;
}

// source: Wien displacement constant 2897.771955 um K (CODATA 2018); asymmetric Stefan-Boltzmann hemisphere thrust GRIP * pi r^2 sigma (T_aft^4 - T_fore^4) / c.
export function evaluateThermalVoyage(
  design: ShelledOrganismDesign,
  distanceM: number,
): ThermalVoyageSummary {
  const radiusM = design.numbers.shellRadiusUm * 1e-6;
  const meanT = design.numbers.shellTemperatureK;
  const halfDelta = 0.5 * design.numbers.aftThermalDeltaK;
  const aftT = meanT + halfDelta;
  const foreT = Math.max(40, meanT - halfDelta);
  const thermalAsymmetryPowerW =
    Math.PI * radiusM * radiusM * PHYSICS.stefanBoltzmannWm2K4 * Math.max(0, aftT ** 4 - foreT ** 4);
  const shellKg = coatMassKg({
    ...ASTROPHAGE_CELL,
    radiusM,
    coatThicknessM: design.numbers.coatThicknessNm * 1e-9,
  });
  const meanStoreMassKg = 0.55 * design.numbers.storeCapacityJ / PHYSICS.speedOfLightMps ** 2;
  const meanMassKg = shellKg + meanStoreMassKg;
  const derivedThermalAccel =
    DRIVE_GRIP * thermalAsymmetryPowerW / (meanMassKg * PHYSICS.speedOfLightMps);
  const accelerationMps2 =
    design.numbers.driveLineShare01 > 0
      ? design.numbers.driveAccelerationMps2
      : Math.max(1e-8, derivedThermalAccel);
  const crossing = crossingFlight(distanceM, accelerationMps2);
  return {
    distanceM,
    thermalAsymmetryPowerW,
    meanMassKg,
    accelerationMps2,
    durationYears: crossing.durationS / PHYSICS.julianYearS,
    peakSpeedOverC: crossing.peakSpeedMps / PHYSICS.speedOfLightMps,
    hasNarrowDriveLine: design.numbers.driveLineShare01 > 0,
    thermalPeakWavelengthUm: 2897.771955 / aftT,
  };
}
