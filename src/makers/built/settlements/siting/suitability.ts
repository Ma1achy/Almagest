import { draw } from '../../../../core/random/chain';
import type { PeopleBaseRecord } from '../records';
import { gridPointOf, type RegionGrid } from './terrain';
import {
  clampUnit,
  distance2M,
  smoothStep,
  squareMetresToHectares,
  type Hectares,
  type LocalPoint2,
  type Metres,
  type Ratio,
  type Years,
} from '../units';

export interface SiteSuitability {
  readonly water: Ratio;
  readonly dry: Ratio;
  readonly food: Ratio;
  readonly harbour: Ratio;
  readonly defence: Ratio;
  readonly ore: Ratio;
  readonly crossing: Ratio;
  readonly level: Ratio;
  readonly total: Ratio;
}

export interface CandidateCore {
  readonly index: number;
  readonly cellIndex: number;
  readonly centre: LocalPoint2;
  readonly elevationM: Metres;
  readonly suitability: SiteSuitability;
  readonly foundedYear: Years;
  readonly abandonedYear: Years | null;
  readonly hinterlandHa: Hectares;
  readonly arableHa: Hectares;
  readonly pastureHa: Hectares;
  readonly woodHa: Hectares;
  readonly isHarbour: boolean;
  readonly isMining: boolean;
}

export function evaluateSiteSuitability(
  grid: RegionGrid,
  cellIndex: number,
  people: PeopleBaseRecord,
): SiteSuitability {
  if (grid.isSea[cellIndex]) {
    return { water: 0, dry: 0, food: 0, harbour: 0, defence: 0, ore: 0, crossing: 0, level: 0, total: 0 };
  }
  const water = smoothStep(1800, 180, grid.distToFreshWaterM[cellIndex]!);
  const dry = smoothStep(0.3, 2.8, grid.heightOverWaterM[cellIndex]! + Math.max(0, grid.elevationM[cellIndex]!) * 0.2);
  const food = clampUnit(grid.soilWorth[cellIndex]! * 1.15 + people.food.fish * 1.4 * grid.harbourWorth[cellIndex]!);
  const harbour = grid.harbourWorth[cellIndex]!;
  const defence = grid.defenceWorth[cellIndex]!;
  const ore = grid.oreWorth[cellIndex]!;
  const crossing = grid.crossingWorth[cellIndex]!;
  const maxSlope = people.environment.ploughMaxSlope + 0.1 + 0.25 * people.food.paddy;
  const level = smoothStep(maxSlope, maxSlope * 0.25, grid.slopeRatio[cellIndex]!);
  const total =
    (0.18 + 0.82 * water) *
    (0.25 + 0.75 * dry) *
    level *
    (0.12 +
      1.0 * food +
      (0.45 + 1.8 * people.food.fish) * harbour +
      0.6 * crossing +
      (0.25 + 0.55 * people.society.warRisk) * defence +
      (0.22 + 0.55 * people.craft.iron) * ore);
  return { water, dry, food, harbour, defence, ore, crossing, level, total };
}

export function describeSuitability(suit: SiteSuitability): string {
  const factors: readonly [string, number][] = [
    ['fresh water close by', suit.water],
    ['fertile arable land', suit.food],
    ['sheltered harbour', suit.harbour],
    ['river crossing', suit.crossing],
    ['defensible high ground', suit.defence],
    ['mineral ore nearby', suit.ore],
  ];
  const top = factors
    .filter(([, score]) => score > 0.35)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label, score]) => `${label} (${score.toFixed(2)})`);
  return top.length ? top.join('; ') : 'open habitable ground';
}

export function selectRegionCores(
  grid: RegionGrid,
  regionSeed: number,
  basePeople: PeopleBaseRecord,
  maxSites: number,
): { readonly cores: readonly CandidateCore[]; readonly ownerByCell: Int32Array } {
  const total = grid.size * grid.size;
  const ownerByCell = new Int32Array(total).fill(-1);
  const suitabilityByCell: SiteSuitability[] = new Array(total);
  const scores = new Float32Array(total);
  const dryCandidates: number[] = [];

  for (let iy = 3; iy < grid.size - 3; iy++) {
    for (let ix = 3; ix < grid.size - 3; ix++) {
      const idx = iy * grid.size + ix;
      const suit = evaluateSiteSuitability(grid, idx, basePeople);
      suitabilityByCell[idx] = suit;
      if (suit.total > 0.08) {
        const tieBreak = 0.94 + 0.12 * draw(regionSeed, 'sites.cell.tie', idx);
        scores[idx] = suit.total * tieBreak;
        dryCandidates.push(idx);
      }
    }
  }

  const cellHa = squareMetresToHectares(grid.stepM * grid.stepM);
  const minSpacingM = Math.max(grid.stepM * 6, (2 * grid.halfExtentM) / (Math.sqrt(maxSites) * 2.2));
  const claimRadiusCells = Math.max(4, Math.round((minSpacingM * 1.15) / grid.stepM));
  const cores: CandidateCore[] = [];

  for (let slot = 0; slot < maxSites; slot++) {
    let bestCell = -1;
    let bestScore = 0;
    for (let k = 0; k < dryCandidates.length; k++) {
      const idx = dryCandidates[k]!;
      if (ownerByCell[idx]! >= 0) continue;
      const s = scores[idx]!;
      if (s <= bestScore) continue;
      const pt = gridPointOf(grid, idx);
      let tooClose = false;
      for (const prev of cores) {
        if (distance2M(pt, prev.centre) < minSpacingM) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        bestScore = s;
        bestCell = idx;
      }
    }
    if (bestCell < 0) break;

    const centre = gridPointOf(grid, bestCell);
    const suit = suitabilityByCell[bestCell]!;
    const cx = bestCell % grid.size;
    const cy = (bestCell / grid.size) | 0;
    let hinterlandHa = 0;
    let arableHa = 0;
    let pastureHa = 0;
    let woodHa = 0;

    for (let dy = -claimRadiusCells; dy <= claimRadiusCells; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= grid.size) continue;
      for (let dx = -claimRadiusCells; dx <= claimRadiusCells; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= grid.size) continue;
        if (dx * dx + dy * dy > claimRadiusCells * claimRadiusCells) continue;
        const nIdx = ny * grid.size + nx;
        if (grid.isSea[nIdx] || ownerByCell[nIdx]! >= 0) continue;
        ownerByCell[nIdx] = slot;
        hinterlandHa += cellHa;
        const soil = grid.soilWorth[nIdx]!;
        const slope = grid.slopeRatio[nIdx]!;
        const wood = grid.woodWorth[nIdx]!;
        if (soil >= 0.25 && slope <= basePeople.environment.ploughMaxSlope + 0.14) {
          arableHa += cellHa * (0.45 + 0.55 * soil);
        } else if (wood >= 0.35) {
          woodHa += cellHa;
        } else {
          pastureHa += cellHa * 0.6;
        }
      }
    }

    const foundedYear =
      slot === 0
        ? 0
        : Math.round(35 + 480 * Math.pow(slot / Math.max(1, maxSites), 0.85) + 45 * draw(regionSeed, 'sites.founded', slot));
    const isHarbour = suit.harbour >= 0.32;
    const isMining = suit.ore >= 0.45;
    const abandonedChance =
      slot >= 2 && (isMining || suit.food < 0.35) && draw(regionSeed, 'sites.abandon.pick', slot) < 0.22;
    const abandonedYear = abandonedChance
      ? foundedYear + Math.round(140 + 420 * draw(regionSeed, 'sites.abandon.span', slot))
      : null;

    cores.push({
      index: slot,
      cellIndex: bestCell,
      centre,
      elevationM: grid.elevationM[bestCell]!,
      suitability: suit,
      foundedYear,
      abandonedYear,
      hinterlandHa,
      arableHa: Math.max(cellHa, arableHa),
      pastureHa,
      woodHa,
      isHarbour,
      isMining,
    });
  }

  return { cores, ownerByCell };
}
