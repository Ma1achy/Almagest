import { childOf } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import {
  describeSuitability,
  selectRegionCores,
  type CandidateCore,
  type SiteSuitability,
} from './suitability';
import type { RegionGrid } from './terrain';
import {
  momentAtElapsedYears,
  type Hectares,
  type LocalPoint2,
  type Metres,
  type Moment,
  type PopulationCount,
  type Years,
} from '../units';

export type SettlementTier = 'hamlet' | 'village' | 'market-town' | 'city' | 'metropolis';

interface SitePlace {
  readonly index: number;
  readonly address: string;
  readonly siteSeed: number;
  readonly cellIndex: number;
  readonly centre: LocalPoint2;
  readonly elevationM: Metres;
  readonly foundedYear: Years;
}

export interface SettlementSite extends SitePlace {
  readonly foundedMoment: Moment;
  readonly rank: number;
  readonly tier: SettlementTier;
  readonly isHarbour: boolean;
  readonly isMining: boolean;
  readonly suitability: SiteSuitability;
  readonly hinterlandHa: Hectares;
  readonly arableHa: Hectares;
  readonly pastureHa: Hectares;
  readonly woodHa: Hectares;
  readonly populationCount: PopulationCount;
  readonly foodCapacityHeads: PopulationCount;
  readonly ruralPopulationCount: PopulationCount;
  readonly urbanRadiusM: Metres;
  readonly why: string;
}

export interface RuinSite extends SitePlace {
  readonly abandonedYear: Years;
  readonly peakPopulationCount: PopulationCount;
  readonly radiusM: Metres;
  readonly why: string;
}

export type LandUseKind = 'sea' | 'unsettled' | 'wood' | 'pasture' | 'arable' | 'built' | 'ruin';

export interface RegionSettlements {
  readonly regionAddress: string;
  readonly regionSeed: number;
  readonly moment: Moment;
  readonly elapsedYears: Years;
  readonly sites: readonly SettlementSite[];
  readonly ruins: readonly RuinSite[];
  readonly ownerByCell: Int32Array;
  readonly landUseByCell: Uint8Array;
  readonly totalPopulationCount: PopulationCount;
  readonly totalUrbanPopulationCount: PopulationCount;
  readonly totalRuralPopulationCount: PopulationCount;
  readonly totalFoodCapacityHeads: PopulationCount;
  readonly totalArableHa: Hectares;
  readonly totalWoodHa: Hectares;
  readonly rankExponentApplied: number;
}

export const LAND_USE_CODE: Readonly<Record<LandUseKind, number>> = {
  sea: 0,
  unsettled: 1,
  wood: 2,
  pasture: 3,
  arable: 4,
  built: 5,
  ruin: 6,
};

function tierForPopulation(population: PopulationCount, rank: number): SettlementTier {
  if (population >= 150000) return 'metropolis';
  if (population >= 18000 || (rank === 1 && population >= 6000)) return 'city';
  if (population >= 2500 || (rank <= 3 && population >= 1200)) return 'market-town';
  if (population >= 220) return 'village';
  return 'hamlet';
}

export function planRegionSettlements(
  grid: RegionGrid,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  regionAddress: string,
  regionSeed: number,
  options: { readonly maxSites?: number; readonly targetRegionPopulation?: PopulationCount } = {},
): RegionSettlements {
  const maxSites = options.maxSites ?? 14;
  const { cores, ownerByCell } = selectRegionCores(grid, regionSeed, peopleRecord.baseRecord, maxSites);
  const total = grid.size * grid.size;
  const landUseByCell = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    landUseByCell[i] = grid.isSea[i] ? LAND_USE_CODE.sea : LAND_USE_CODE.unsettled;
  }

  const elapsedYears = snapshot.elapsedYears;
  const activeCores: CandidateCore[] = [];
  const ruins: RuinSite[] = [];

  for (const core of cores) {
    if (elapsedYears < core.foundedYear) continue;
    const siteSeed = childOf(regionSeed, 'stand', core.index);
    const address = `${regionAddress}/settlement/${core.index}`;
    const abandonedByCollapse = !snapshot.alive;
    const abandonedLocally = core.abandonedYear !== null && elapsedYears >= core.abandonedYear;
    if (abandonedByCollapse || abandonedLocally) {
      const abandonedYear = abandonedByCollapse
        ? Math.min(elapsedYears, peopleRecord.fall.years)
        : core.abandonedYear!;
      const peakPop = Math.max(60, Math.round(core.arableHa / Math.max(0.15, peopleRecord.baseRecord.food.landPerHeadHa) * 0.5));
      ruins.push({
        index: core.index,
        address,
        siteSeed,
        cellIndex: core.cellIndex,
        centre: core.centre,
        elevationM: core.elevationM,
        foundedYear: core.foundedYear,
        abandonedYear,
        peakPopulationCount: peakPop,
        radiusM: Math.max(60, Math.sqrt(peakPop) * 9),
        why: abandonedByCollapse
          ? `ruins left after civilisation collapse at ${abandonedYear.toFixed(0)} yr`
          : `abandoned at ${abandonedYear.toFixed(0)} yr after ${core.isMining ? 'ore seam depletion' : 'local trade shift'}`,
      });
      continue;
    }
    activeCores.push(core);
  }

  const regionalFoodBase = activeCores.reduce((sum, core) => {
    const fishHeads = core.isHarbour ? 450 * (0.4 + peopleRecord.baseRecord.food.fish * 4) : 0;
    const arableHeads = (core.arableHa + core.pastureHa * 0.35) / Math.max(0.04, snapshot.landPerHeadHa);
    return sum + Math.floor((arableHeads + fishHeads) / Math.max(0.25, snapshot.localFoodShare));
  }, 0);

  const regionalCapacity = regionalFoodBase;
  const desiredPop =
    options.targetRegionPopulation !== undefined
      ? Math.min(regionalCapacity, Math.max(0, Math.round(options.targetRegionPopulation)))
      : Math.min(
          regionalCapacity,
          Math.max(
            activeCores.length > 0 && snapshot.alive ? activeCores.length * 30 : 0,
            Math.round(regionalCapacity * Math.min(0.95, snapshot.populationCount / Math.max(1, snapshot.foodCapacityHeads))),
          ),
        );

  // source: Zipf's rank-size law P_r = P_1 * r^(-alpha) for urban settlement hierarchy.
  const rankedCores = [...activeCores].sort(
    (a, b) =>
      b.suitability.total * (1 + 0.5 * Number(b.isHarbour)) -
        a.suitability.total * (1 + 0.5 * Number(a.isHarbour)) || a.index - b.index,
  );
  const alpha = snapshot.rankExponent;
  const rawWeights = rankedCores.map((_, idx) => Math.pow(idx + 1, -alpha));
  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;
  const urbanTarget = Math.round(desiredPop * Math.max(0.15, snapshot.urbanShare));
  const ruralTarget = Math.max(0, desiredPop - urbanTarget);

  const sites: SettlementSite[] = [];
  let assignedUrban = 0;
  let assignedRural = 0;
  let totalArableHa = 0;
  let totalWoodHa = 0;
  let totalFoodCap = 0;

  for (let i = 0; i < rankedCores.length; i++) {
    const core = rankedCores[i]!;
    const rank = i + 1;
    const share = rawWeights[i]! / weightSum;
    const isLast = i === rankedCores.length - 1;
    const urbanPop = isLast ? Math.max(0, urbanTarget - assignedUrban) : Math.round(urbanTarget * share);
    const ruralPop = isLast ? Math.max(0, ruralTarget - assignedRural) : Math.round(ruralTarget * share);
    assignedUrban += urbanPop;
    assignedRural += ruralPop;

    const fishHeads = core.isHarbour ? 450 * (0.4 + peopleRecord.baseRecord.food.fish * 4) : 0;
    const localHeads = Math.floor((core.arableHa + core.pastureHa * 0.35) / Math.max(0.04, snapshot.landPerHeadHa) + fishHeads);
    const siteFoodCap = Math.floor(localHeads / Math.max(0.25, snapshot.localFoodShare));

    const siteSeed = childOf(regionSeed, 'stand', core.index);
    const address = `${regionAddress}/settlement/${core.index}`;
    const urbanRadiusM = Math.max(85, Math.min(2600, Math.sqrt(urbanPop) * 14));
    const tier = tierForPopulation(urbanPop, rank);

    totalArableHa += core.arableHa;
    totalWoodHa += core.woodHa;
    totalFoodCap += siteFoodCap;

    sites.push({
      index: core.index,
      address,
      siteSeed,
      cellIndex: core.cellIndex,
      centre: core.centre,
      elevationM: core.elevationM,
      foundedYear: core.foundedYear,
      foundedMoment: momentAtElapsedYears(peopleRecord.originMoment, core.foundedYear),
      rank,
      tier,
      isHarbour: core.isHarbour,
      isMining: core.isMining,
      suitability: core.suitability,
      hinterlandHa: core.hinterlandHa,
      arableHa: core.arableHa,
      pastureHa: core.pastureHa,
      woodHa: core.woodHa,
      populationCount: urbanPop,
      foodCapacityHeads: siteFoodCap,
      ruralPopulationCount: ruralPop,
      urbanRadiusM,
      why: `${tier} (rank ${rank}): ${describeSuitability(core.suitability)}`,
    });
  }

  for (let i = 0; i < total; i++) {
    if (grid.isSea[i]) continue;
    const owner = ownerByCell[i]!;
    if (owner < 0) continue;
    const soil = grid.soilWorth[i]!;
    const wood = grid.woodWorth[i]!;
    const slope = grid.slopeRatio[i]!;
    if (soil >= 0.25 && slope <= peopleRecord.baseRecord.environment.ploughMaxSlope + 0.14) {
      landUseByCell[i] = LAND_USE_CODE.arable;
    } else if (wood >= 0.35) {
      landUseByCell[i] = LAND_USE_CODE.wood;
    } else {
      landUseByCell[i] = LAND_USE_CODE.pasture;
    }
  }

  for (const site of sites) {
    const rCells = Math.max(1, Math.ceil(site.urbanRadiusM / grid.stepM));
    const cx = site.cellIndex % grid.size;
    const cy = (site.cellIndex / grid.size) | 0;
    for (let dy = -rCells; dy <= rCells; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= grid.size) continue;
      for (let dx = -rCells; dx <= rCells; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= grid.size) continue;
        if (dx * dx + dy * dy <= rCells * rCells) {
          const idx = ny * grid.size + nx;
          if (!grid.isSea[idx]) landUseByCell[idx] = LAND_USE_CODE.built;
        }
      }
    }
  }

  for (const ruin of ruins) {
    const idx = ruin.cellIndex;
    if (!grid.isSea[idx]) landUseByCell[idx] = LAND_USE_CODE.ruin;
  }

  const totalUrbanPopulationCount = sites.reduce((sum, s) => sum + s.populationCount, 0);
  const totalRuralPopulationCount = sites.reduce((sum, s) => sum + s.ruralPopulationCount, 0);
  const totalPopulationCount = totalUrbanPopulationCount + totalRuralPopulationCount;

  return {
    regionAddress,
    regionSeed,
    moment: snapshot.moment,
    elapsedYears,
    sites,
    ruins,
    ownerByCell,
    landUseByCell,
    totalPopulationCount,
    totalUrbanPopulationCount,
    totalRuralPopulationCount,
    totalFoodCapacityHeads: totalFoodCap,
    totalArableHa,
    totalWoodHa,
    rankExponentApplied: alpha,
  };
}
