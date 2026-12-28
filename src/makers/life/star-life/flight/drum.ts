import {
  ASTROPHAGE_CELL,
  DRIVE_GRIP,
  PHYSICS,
  cellMassKg,
  cellShadowM2,
  coatMassKg,
  drivePowerW,
  driveThrustN,
} from '../constants';
import type { Measured, NumberRange } from '../designs';
import type { Vec3 } from '../growth/surface-noise';

// source: owner's brief part 3 & star-life-2 item 7: living Astrophage rotary drum thruster (0.4 m diameter, 0.2 m long, 0.5 mm gap, ~100 rpm -> ~2.2 g, CO2-band lure lamp behind front plate, open rear 25.984 um exhaust).
export type DrumNumberKey =
  | 'outerDiameterM'
  | 'drumLengthM'
  | 'annularGapM'
  | 'spinRpm'
  | 'activeCellLayers'
  | 'cellDriveAccelMps2'
  | 'lureBandShortUm'
  | 'lureBandLongUm'
  | 'lureLampPowerW';

export type DrumPartKey = 'housing' | 'spin' | 'fuelLayer' | 'lureLamp';
export type DrumEngineDesign = Measured<DrumNumberKey>;

export const DRUM_RANGES: Readonly<Record<DrumNumberKey, NumberRange>> = {
  outerDiameterM: { min: 0.12, max: 2.4, unit: 'm' },
  drumLengthM: { min: 0.08, max: 1.6, unit: 'm' },
  annularGapM: { min: 0.0002, max: 0.003, unit: 'm' },
  spinRpm: { min: 30, max: 600, unit: 'rpm' },
  activeCellLayers: { min: 4, max: 250, unit: 'layers' },
  cellDriveAccelMps2: { min: 1, max: 30, unit: 'm/s2' },
  lureBandShortUm: { min: PHYSICS.co2BandShortUm, max: PHYSICS.co2BandShortUm, unit: 'um' },
  lureBandLongUm: { min: PHYSICS.co2BandLongUm, max: PHYSICS.co2BandLongUm, unit: 'um' },
  lureLampPowerW: { min: 5, max: 800, unit: 'W' },
};

export const DRUM_PARTS: Readonly<Record<DrumPartKey, readonly DrumNumberKey[]>> = {
  housing: ['outerDiameterM', 'drumLengthM', 'annularGapM'],
  spin: ['spinRpm'],
  fuelLayer: ['activeCellLayers', 'cellDriveAccelMps2'],
  lureLamp: ['lureBandShortUm', 'lureBandLongUm', 'lureLampPowerW'],
};

export const DRUM_ENGINE_DESIGN: DrumEngineDesign = {
  id: 'living-astrophage-drum',
  name: 'The drum engine',
  credit: 'The drum is the owner\'s; Astrophage is Andy Weir\'s, Project Hail Mary',
  numbers: {
    outerDiameterM: 0.4,
    drumLengthM: 0.2,
    annularGapM: 0.0005,
    spinRpm: 100,
    activeCellLayers: 40,
    cellDriveAccelMps2: 10,
    lureBandShortUm: PHYSICS.co2BandShortUm,
    lureBandLongUm: PHYSICS.co2BandLongUm,
    lureLampPowerW: 45,
  },
};

export interface DrumEnginePerformance {
  readonly rotorRadiusM: number;
  readonly statorInnerRadiusM: number;
  readonly angularSpeedRadPerS: number;
  readonly wallCentrifugalMps2: number;
  readonly wallCentrifugalG: number;
  readonly fullOverSpentWeightRatio: number;
  readonly activeCellsOnFrontPlate: number;
  readonly petrovaExhaustPowerW: number;
  readonly thrustN: number;
  readonly spentShellExhaustKgPerS: number;
  readonly visibleExhaustRadianceWm2Sr: number;
  readonly petrovaBandRadianceWm2Sr: number;
}

const STANDARD_GRAVITY_MPS2 = 9.80665;

export function evaluateDrumEngine(design: DrumEngineDesign = DRUM_ENGINE_DESIGN): DrumEnginePerformance {
  const n = design.numbers;
  const statorInnerRadiusM = 0.5 * n.outerDiameterM;
  const rotorRadiusM = Math.max(0.01, statorInnerRadiusM - n.annularGapM);
  const angularSpeedRadPerS = n.spinRpm * 2 * Math.PI / 60;
  const wallCentrifugalMps2 = angularSpeedRadPerS ** 2 * rotorRadiusM;
  const wallCentrifugalG = wallCentrifugalMps2 / STANDARD_GRAVITY_MPS2;

  const fullMassKg = cellMassKg(1, ASTROPHAGE_CELL);
  const spentMassKg = coatMassKg(ASTROPHAGE_CELL);
  const fullOverSpentWeightRatio = fullMassKg / spentMassKg;

  const exitCoreRadiusM = 0.28 * rotorRadiusM;
  const activePlateAreaM2 = Math.PI * (rotorRadiusM ** 2 - exitCoreRadiusM ** 2);
  const cellsPerLayer = activePlateAreaM2 / cellShadowM2(ASTROPHAGE_CELL);
  const activeCellsOnFrontPlate = cellsPerLayer * n.activeCellLayers;

  const meanWorkingMassKg = cellMassKg(0.55, ASTROPHAGE_CELL);
  const powerPerCellW = drivePowerW(n.cellDriveAccelMps2, meanWorkingMassKg);
  const petrovaExhaustPowerW = activeCellsOnFrontPlate * powerPerCellW;
  const thrustN = driveThrustN(petrovaExhaustPowerW);

  const energyUsedPerCellJ = (1 - ASTROPHAGE_CELL.leastStoreShare) * ASTROPHAGE_CELL.storeJ;
  const cellResidenceS = energyUsedPerCellJ / Math.max(powerPerCellW, 1e-30);
  const spentCellsPerS = activeCellsOnFrontPlate / cellResidenceS;
  const spentShellExhaustKgPerS = spentCellsPerS * spentMassKg;

  // source: 370 K blackbody has zero visible glow; all thrust power exits in the 25.984 um Petrova line out the open rear aperture.
  const rearApertureM2 = Math.PI * rotorRadiusM ** 2;
  const petrovaBandRadianceWm2Sr =
    petrovaExhaustPowerW / Math.max(rearApertureM2 * Math.PI * DRIVE_GRIP, 1e-12);

  return {
    rotorRadiusM,
    statorInnerRadiusM,
    angularSpeedRadPerS,
    wallCentrifugalMps2,
    wallCentrifugalG,
    fullOverSpentWeightRatio,
    activeCellsOnFrontPlate,
    petrovaExhaustPowerW,
    thrustN,
    spentShellExhaustKgPerS,
    visibleExhaustRadianceWm2Sr: 0,
    petrovaBandRadianceWm2Sr,
  };
}

export interface DrumFrame3 {
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
  readonly p: Vec3;
}

export type DrumProfile = readonly (readonly [radiusM: number, zM: number])[];

export interface DrumSolidSink {
  turned(
    frame: DrumFrame3,
    profile: DrumProfile,
    sides: number,
    startAngleRad: number,
    endAngleRad: number,
    smoothAngleRad: number,
    materialIndex: number,
  ): void;
  rod(start: Vec3, end: Vec3, radiusM: number, sides: number, materialIndex: number): void;
}

export interface DrumMaterialPalette {
  readonly outerStator: number;
  readonly innerRotor: number;
  readonly livingAstrophageLayer: number;
  readonly frontWindow: number;
  readonly co2LureLamp: number;
}

const DEFAULT_DRUM_PALETTE: DrumMaterialPalette = {
  outerStator: 3,
  innerRotor: 15,
  livingAstrophageLayer: 10,
  frontWindow: 12,
  co2LureLamp: 9,
};

const ORIGIN_FRAME: DrumFrame3 = {
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
  p: [0, 0, 0],
};

export function writeDrumEngineToSolid(
  sink: DrumSolidSink,
  design: DrumEngineDesign = DRUM_ENGINE_DESIGN,
  options: {
    readonly cutaway?: boolean;
    readonly frame?: DrumFrame3;
    readonly materials?: DrumMaterialPalette;
  } = {},
): DrumEnginePerformance {
  const perf = evaluateDrumEngine(design);
  const frame = options.frame ?? ORIGIN_FRAME;
  const mat = options.materials ?? DEFAULT_DRUM_PALETTE;
  const sweepFraction = options.cutaway ? 0.75 : 1;
  const sweepEnd = sweepFraction * 2 * Math.PI;
  const seg48 = Math.round(48 * sweepFraction);
  const seg36 = Math.round(36 * sweepFraction);
  const len = design.numbers.drumLengthM;
  const rOut = perf.statorInnerRadiusM + 0.012;
  const rStatorIn = perf.statorInnerRadiusM;
  const rRotor = perf.rotorRadiusM;
  const rRotorIn = Math.max(0.01, rRotor - 0.008);
  const rCoreExit = 0.28 * rRotor;

  sink.turned(
    frame,
    [
      [rStatorIn * 0.92, 0],
      [rOut, 0],
      [rOut, len + 0.03],
      [0, len + 0.03],
    ],
    seg48,
    0,
    sweepEnd,
    0.4,
    mat.outerStator,
  );

  sink.turned(
    frame,
    [
      [rRotorIn, 0.006],
      [rRotor, 0.006],
      [rRotor, len - 0.004],
      [rRotorIn, len - 0.004],
    ],
    seg48,
    0,
    sweepEnd,
    0.4,
    mat.innerRotor,
  );

  const gapMid = 0.5 * (rStatorIn + rRotor);
  sink.turned(
    frame,
    [
      [rRotor * 0.96, 0.005],
      [gapMid, 0.005],
      [gapMid, len - 0.002],
      [rCoreExit, len - 0.002],
    ],
    seg48,
    0,
    sweepEnd,
    0.5,
    mat.livingAstrophageLayer,
  );

  sink.turned(
    frame,
    [
      [rCoreExit * 0.5, len - 0.008],
      [rRotorIn, len - 0.008],
      [rRotorIn, len],
      [rCoreExit * 0.5, len],
    ],
    seg36,
    0,
    sweepEnd,
    0.2,
    mat.frontWindow,
  );

  const lampZ0 = len + 0.004;
  const lampZ1 = len + 0.022;
  sink.rod(
    [frame.p[0], frame.p[1], frame.p[2] + lampZ0],
    [frame.p[0], frame.p[1], frame.p[2] + lampZ1],
    rCoreExit * 0.75,
    24,
    mat.co2LureLamp,
  );

  return perf;
}
