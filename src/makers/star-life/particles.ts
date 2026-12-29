import { seconds, type Moment } from '../../universe/clock';
import {
  ASTROPHAGE_CELL,
  DRIVE_GRIP,
  PHYSICS,
  cellCountForCover,
  cellMassKg,
  cellShadowM2,
  coatMassKg,
  shellHeatW,
  storeCapacityJ,
} from './constants';
import { hourAt, lumpAt } from './arc';
import type { StarLifeFace } from './face';
import { MAT_HUNGER_DECKS } from './mat';
import { WIND } from './quarry';

// credit: Andy Weir, Project Hail Mary; canonical Astrophage particle record read by exp/particles with no second copy.
export const ASTROPHAGE_PARTICLE = {
  id: 'astrophage',
  name: 'Astrophage',
  radiusM: ASTROPHAGE_CELL.radiusM,
  diameterM: 2 * ASTROPHAGE_CELL.radiusM,
  crossSectionM2: cellShadowM2(ASTROPHAGE_CELL),
  emptyShellMassKg: coatMassKg(ASTROPHAGE_CELL),
  fullCellMassKg: cellMassKg(1, ASTROPHAGE_CELL),
  storeCapacityJ: storeCapacityJ(ASTROPHAGE_CELL),
  shellTemperatureK: ASTROPHAGE_CELL.shellTemperatureK,
  shellThermalPowerW: shellHeatW(ASTROPHAGE_CELL),
  broadbandAlbedo: 0,
  driveLineWavelengthM: ASTROPHAGE_CELL.driveLineWavelengthM,
  driveLineWavelengthUm: ASTROPHAGE_CELL.driveLineWavelengthM * 1e6,
  driveLineWidthRatio: ASTROPHAGE_CELL.driveLineWidthRatio,
  driveLobePattern: 'huygens-cardioid' as const,
  driveMomentumGrip: DRIVE_GRIP,
} as const;

export interface StarLifePopulationCounts {
  readonly onStarUpperDeckCount: number;
  readonly onStarLowerDeckCount: number;
  readonly onStarTotalCount: number;
  readonly outboundInFlightCount: number;
  readonly inboundInFlightCount: number;
  readonly inQuarryCloudCount: number;
  readonly totalCellCount: number;
  readonly totalShellCarbonKg: number;
  readonly totalMassWithEnergyKg: number;
  readonly totalStoredEnergyJ: number;
}

export function particleCountsOf(
  face: StarLifeFace,
  starRadiusM: number,
): StarLifePopulationCounts {
  if (face.coverMean <= 0) {
    return {
      onStarUpperDeckCount: 0,
      onStarLowerDeckCount: 0,
      onStarTotalCount: 0,
      outboundInFlightCount: 0,
      inboundInFlightCount: 0,
      inQuarryCloudCount: 0,
      totalCellCount: 0,
      totalShellCarbonKg: 0,
      totalMassWithEnergyKg: 0,
      totalStoredEnergyJ: 0,
    };
  }

  const onStarTotalCount = cellCountForCover(face.coverMean, starRadiusM, ASTROPHAGE_CELL);
  const lowerDeck = MAT_HUNGER_DECKS[0];
  const upperDeck = MAT_HUNGER_DECKS[1];
  const onStarLowerDeckCount = onStarTotalCount * lowerDeck.depthShare;
  const onStarUpperDeckCount = onStarTotalCount * upperDeck.depthShare;

  const outboundInFlightCount = face.arc.outboundCellsPerS * face.arc.flightDurationS;
  const inboundInFlightCount = face.arc.inboundCellsPerS * face.arc.flightBackS;
  const inQuarryCloudCount = face.arc.outboundCellsPerS * WIND.days * PHYSICS.dayS;

  const totalCellCount =
    onStarTotalCount + outboundInFlightCount + inboundInFlightCount + inQuarryCloudCount;

  const shellKg = ASTROPHAGE_PARTICLE.emptyShellMassKg;
  const capJ = ASTROPHAGE_PARTICLE.storeCapacityJ;
  const { fullnessOut: meanOutFullness, fullnessBack: meanBackFullness } = face.arc;
  const meanQuarryFullness = 0.5 * (meanOutFullness + meanBackFullness);

  const totalStoredEnergyJ =
    capJ *
    (onStarLowerDeckCount * lowerDeck.meanFullness01 +
      onStarUpperDeckCount * upperDeck.meanFullness01 +
      outboundInFlightCount * meanOutFullness +
      inboundInFlightCount * meanBackFullness +
      inQuarryCloudCount * meanQuarryFullness);

  const totalShellCarbonKg = totalCellCount * shellKg;
  const totalMassWithEnergyKg = totalShellCarbonKg + totalStoredEnergyJ / PHYSICS.speedOfLightMps ** 2;

  return {
    onStarUpperDeckCount,
    onStarLowerDeckCount,
    onStarTotalCount,
    outboundInFlightCount,
    inboundInFlightCount,
    inQuarryCloudCount,
    totalCellCount,
    totalShellCarbonKg,
    totalMassWithEnergyKg,
    totalStoredEnergyJ,
  };
}

export interface StreamParticleSample {
  readonly progress01: number;
  readonly flightTimeShare01: number;
  readonly speedMps: number;
  readonly cellsPerMeterAlongStream: number;
  readonly fullness01: number;
  readonly cellMassKg: number;
  readonly drivePowerPerCellW: number;
  readonly shellThermalPowerPerCellW: number;
}

export function sampleStreamParticlesAt(options: {
  readonly face: StarLifeFace;
  readonly pathLengthM: number;
  readonly progress01: number;
  readonly outbound: boolean;
  readonly moment: Moment;
  readonly epoch?: Moment;
}): StreamParticleSample {
  const progress = Math.min(1, Math.max(0, options.progress01));
  const flightTimeShare01 = hourAt(progress);
  const flightS = Math.max(options.outbound ? options.face.arc.flightDurationS : options.face.arc.flightBackS, 1);
  const halfProgress = progress < 0.5 ? progress : 1 - progress;
  const speedMps =
    options.face.coverMean <= 0
      ? 0
      : Math.sqrt((2 * options.pathLengthM / flightS * Math.sqrt(2 * halfProgress)) ** 2 + 1.2e4 ** 2);

  const elapsedDays = seconds(options.moment - (options.epoch ?? 0n)) / PHYSICS.dayS;
  const lumpFactor =
    options.face.coverMean <= 0
      ? 0
      : lumpAt(progress, options.outbound, flightS, elapsedDays, [0.4, 1.7, 3.1]);
  const flowPerS = options.outbound
    ? options.face.arc.outboundCellsPerS
    : options.face.arc.inboundCellsPerS;
  const cellsPerMeterAlongStream = speedMps > 0 ? flowPerS * lumpFactor / speedMps : 0;

  const fullness01 = options.outbound ? options.face.arc.fullnessOut : options.face.arc.fullnessBack;
  const massKg = cellMassKg(fullness01, ASTROPHAGE_CELL);
  const totalWayPowerW = options.outbound
    ? options.face.arc.petrovaPowerOutW
    : options.face.arc.petrovaPowerBackW;
  const totalWayCells = Math.max(flowPerS * flightS, 1e-30);
  const drivePowerPerCellW = options.face.coverMean > 0 ? totalWayPowerW / totalWayCells : 0;

  return {
    progress01: progress,
    flightTimeShare01,
    speedMps,
    cellsPerMeterAlongStream,
    fullness01,
    cellMassKg: massKg,
    drivePowerPerCellW,
    shellThermalPowerPerCellW: ASTROPHAGE_PARTICLE.shellThermalPowerW,
  };
}
