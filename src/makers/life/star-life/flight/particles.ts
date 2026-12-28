import { seconds, type Moment } from '../../../../universe/time/clock';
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
} from '../constants';
import { lumpAt } from './arc';
import { placeAt, type Flown, type OnTheWay } from './flown';
import type { StarLifeFace } from '../face';
import { MAT_HUNGER_DECKS } from '../growth/mat';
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

export interface StreamParticleSample extends OnTheWay {
  readonly cellsPerMeterAlongStream: number;
  readonly fullness01: number;
  readonly cellMassKg: number;
  readonly drivePowerPerCellW: number;
  readonly shellThermalPowerPerCellW: number;
}

const LUMP_PHASES = [0.4, 1.7, 3.1] as const;
export function sampleStreamParticlesAt({ face, strand, elapsedS, outbound, moment }: {
  readonly face: StarLifeFace;
  readonly strand: Flown;
  readonly elapsedS: number;
  readonly outbound: boolean;
  readonly moment: Moment;
}): StreamParticleSample {
  const on = placeAt(strand, elapsedS), { arc } = face, flowPerS = outbound ? arc.outboundCellsPerS : arc.inboundCellsPerS, lump = lumpAt(on.alongShare, outbound, strand.durationS, seconds(moment) / PHYSICS.dayS, LUMP_PHASES);
  const fullness01 = outbound ? arc.fullnessOut : arc.fullnessBack, wayPowerW = outbound ? arc.petrovaPowerOutW : arc.petrovaPowerBackW, flightS = outbound ? arc.flightDurationS : arc.flightBackS;
  return {
    ...on, fullness01, cellMassKg: cellMassKg(fullness01, ASTROPHAGE_CELL), shellThermalPowerPerCellW: ASTROPHAGE_PARTICLE.shellThermalPowerW,
    cellsPerMeterAlongStream: on.speedMps > 0 ? flowPerS * lump / on.speedMps : 0, drivePowerPerCellW: flowPerS > 0 ? wayPowerW / (flowPerS * flightS) : 0,
  };
}
