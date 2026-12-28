import { irradianceWm2 } from '../../../../core/physics/light/stellar';
import {
  ASTROPHAGE_CELL,
  PHYSICS,
  cellCountForCover,
  cellMassKg,
  cellShadowM2,
  coatMassKg,
  shellHeatW,
  storeCapacityJ,
} from '../constants';
import type { StarLifeFace } from '../face';
import { evenly } from './mat';
import { MAT_HUNGER_DECKS } from './mat';

export type StarLifeLevelId = 'star-share' | 'place-cover' | 'crowd' | 'cell';

export function chooseStarLifeLevel(options: {
  readonly starRadiusPx: number;
  readonly patchFootprintM: number;
  readonly nearestCellPx: number;
}): StarLifeLevelId {
  if (options.nearestCellPx >= 0.45) return 'cell';
  if (options.patchFootprintM <= 5e4) return 'crowd';
  if (options.starRadiusPx >= 2.5) return 'place-cover';
  return 'star-share';
}

export interface LevelConservationTotals {
  readonly level: StarLifeLevelId;
  readonly totalCells: number;
  readonly totalMassKg: number;
  readonly interceptedStarlightW: number;
  readonly outwardShellHeatW: number;
  readonly petrovaLineW: number;
}

export interface StarLifeLevelHierarchy {
  readonly chosen: StarLifeLevelId;
  readonly starShare: LevelConservationTotals;
  readonly placeCover: LevelConservationTotals & { readonly patchCount: number };
  readonly crowd: LevelConservationTotals & { readonly deckCount: number };
  readonly cell: LevelConservationTotals & { readonly representativeSampleCells: number };
}

export function evaluateStarLifeLevels(options: {
  readonly face: StarLifeFace;
  readonly starLuminosityW: number;
  readonly starRadiusM: number;
  readonly starRadiusPx?: number;
  readonly patchFootprintM?: number;
  readonly nearestCellPx?: number;
  readonly sphericalSamples?: number;
}): StarLifeLevelHierarchy {
  const chosen = chooseStarLifeLevel({
    starRadiusPx: options.starRadiusPx ?? 1,
    patchFootprintM: options.patchFootprintM ?? 1e7,
    nearestCellPx: options.nearestCellPx ?? 0,
  });

  const lowerDeck = MAT_HUNGER_DECKS[0];
  const upperDeck = MAT_HUNGER_DECKS[1];
  const meanStarFullness =
    lowerDeck.depthShare * lowerDeck.meanFullness01 + upperDeck.depthShare * upperDeck.meanFullness01;

  const meanCellMassKg = cellMassKg(meanStarFullness, ASTROPHAGE_CELL);
  const singleShellHeatOutW = 0.5 * shellHeatW(ASTROPHAGE_CELL);
  const petrovaTotalW = options.face.energy.petrovaLinePowerW;

  const starTotalCells = cellCountForCover(options.face.coverMean, options.starRadiusM, ASTROPHAGE_CELL);
  const starShare: LevelConservationTotals = {
    level: 'star-share',
    totalCells: starTotalCells,
    totalMassKg: starTotalCells * meanCellMassKg,
    interceptedStarlightW: options.starLuminosityW * options.face.coverMean,
    outwardShellHeatW: options.face.energy.shellHeatOutwardW,
    petrovaLineW: petrovaTotalW,
  };

  const patchCount = Math.max(64, options.sphericalSamples ?? 512);
  const directions = evenly(patchCount);
  const patchAreaM2 = 4 * Math.PI * options.starRadiusM * options.starRadiusM / patchCount;
  const surfaceFluxWm2 = irradianceWm2(options.starLuminosityW, options.starRadiusM);
  const shadowM2 = cellShadowM2(ASTROPHAGE_CELL);

  let placeCells = 0;
  let placeLightW = 0;
  for (const dir of directions) {
    const localCover = options.face.coverAt(dir);
    placeCells += localCover * patchAreaM2 / shadowM2;
    placeLightW += localCover * patchAreaM2 * surfaceFluxWm2;
  }
  const heatScale =
    starTotalCells > 0 ? options.face.energy.shellHeatOutwardW / (starTotalCells * singleShellHeatOutW) : 1;

  const placeCover: LevelConservationTotals & { readonly patchCount: number } = {
    level: 'place-cover',
    patchCount,
    totalCells: placeCells,
    totalMassKg: placeCells * meanCellMassKg,
    interceptedStarlightW: placeLightW,
    outwardShellHeatW: placeCells * singleShellHeatOutW * heatScale,
    petrovaLineW: options.face.coverMean > 0 ? petrovaTotalW * (placeCells / Math.max(starTotalCells, 1e-30)) : 0,
  };

  let crowdCells = 0;
  let crowdMassKg = 0;
  for (const deck of MAT_HUNGER_DECKS) {
    const deckShellRadiusM = options.starRadiusM * deck.radiusOverStar;
    const deckThicknessM = 0.002 * options.starRadiusM;
    const deckVolumeM3 = 4 * Math.PI * deckShellRadiusM ** 2 * deckThicknessM;
    const deckDensityPerM3 = (placeCells * deck.depthShare) / deckVolumeM3;
    const deckCells = deckDensityPerM3 * deckVolumeM3;
    crowdCells += deckCells;
    crowdMassKg += deckCells * cellMassKg(deck.meanFullness01, ASTROPHAGE_CELL);
  }

  const crowd: LevelConservationTotals & { readonly deckCount: number } = {
    level: 'crowd',
    deckCount: MAT_HUNGER_DECKS.length,
    totalCells: crowdCells,
    totalMassKg: crowdMassKg,
    interceptedStarlightW: placeLightW * (crowdCells / Math.max(placeCells, 1e-30) || 0),
    outwardShellHeatW: crowdCells * singleShellHeatOutW * heatScale,
    petrovaLineW: options.face.coverMean > 0 ? petrovaTotalW * (crowdCells / Math.max(starTotalCells, 1e-30)) : 0,
  };

  const sampleCount = 100;
  let sampleMassSumKg = 0;
  let sampleHeatSumW = 0;
  const shellKg = coatMassKg(ASTROPHAGE_CELL);
  const fullStoreKg = storeCapacityJ(ASTROPHAGE_CELL) / PHYSICS.speedOfLightMps ** 2;
  const lowerSamples = Math.round(sampleCount * lowerDeck.depthShare);
  for (let i = 0; i < sampleCount; i++) {
    const fullness = i < lowerSamples ? lowerDeck.meanFullness01 : upperDeck.meanFullness01;
    sampleMassSumKg += shellKg + fullness * fullStoreKg;
    sampleHeatSumW += singleShellHeatOutW * heatScale;
  }
  const tileMultiplier = crowdCells / sampleCount;

  const cell: LevelConservationTotals & { readonly representativeSampleCells: number } = {
    level: 'cell',
    representativeSampleCells: sampleCount,
    totalCells: sampleCount * tileMultiplier,
    totalMassKg: sampleMassSumKg * tileMultiplier,
    interceptedStarlightW: crowd.interceptedStarlightW,
    outwardShellHeatW: sampleHeatSumW * tileMultiplier,
    petrovaLineW: crowd.petrovaLineW,
  };

  return {
    chosen,
    starShare,
    placeCover,
    crowd,
    cell,
  };
}
