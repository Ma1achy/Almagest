import { pow } from '../../../../core/math/det';
import type { Quay } from '../town/quay';
import { settlementPart } from '../address';
import { childOf } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import { beforeFall } from '../people/evaluate';
import { abandonedRegion } from './abandonment';
import { allocatePopulation } from './allocation';
import {
  describeSuitability,
  selectRegionCores,
  type SiteSuitability,
} from './suitability';
import type { RegionGrid } from './terrain';
import { campOf, type ForagingCamp } from './foraging';
import { regionalProvision } from './provision';
import {
  momentAtElapsedYears,
  type Hectares,
  type LocalPoint2,
  type Metres,
  type Moment,
  type PopulationCount,
  type Years,
} from '../units';

export type SettlementTier = 'camp' | 'hamlet' | 'village' | 'market-town' | 'city' | 'metropolis';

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
  readonly quay?: Quay;
  readonly approaches?: readonly (readonly LocalPoint2[])[];
  readonly isMining: boolean;
  readonly suitability: SiteSuitability;
  readonly hinterlandHa: Hectares;
  readonly arableHa: Hectares;
  readonly pastureHa: Hectares;
  readonly woodHa: Hectares;
  readonly populationCount: PopulationCount;
  readonly localFoodCapacityHeads: PopulationCount;
  readonly foodCapacityHeads: PopulationCount;
  readonly ruralPopulationCount: PopulationCount;
  readonly urbanRadiusM: Metres;
  readonly camp?: ForagingCamp;
  readonly why: string;
}

export interface RuinSite extends SitePlace {
  readonly abandonedYear: Years;
  readonly populationAtAbandonment: PopulationCount;
  readonly formerSite: SettlementSite;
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
  readonly beforeAbandonment?: CivilisationSnapshot;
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
  options: RegionPlanOptions = {},
): RegionSettlements {
  const { fall } = peopleRecord;
  if (snapshot.elapsedYears < fall.years) return planOccupiedRegion(grid, peopleRecord, snapshot, regionAddress, regionSeed, options);
  const before = options.beforeAbandonment ?? beforeFall(peopleRecord);
  const occupied = planOccupiedRegion(grid, peopleRecord, before, regionAddress, regionSeed, {
    maxSites: options.maxSites,
    targetRegionPopulation: options.populationShare === undefined
      ? options.targetRegionPopulation : Math.round(before.populationCount * options.populationShare),
  });
  return abandonedRegion(grid, occupied, before, snapshot, fall, LAND_USE_CODE);
}

interface RegionPlanOptions {
  readonly maxSites?: number;
  readonly targetRegionPopulation?: PopulationCount;
  readonly populationShare?: number;
  readonly beforeAbandonment?: CivilisationSnapshot;
}

function planOccupiedRegion(
  grid: RegionGrid, peopleRecord: WorldPeopleRecord, snapshot: CivilisationSnapshot, regionAddress: string,
  regionSeed: number, options: RegionPlanOptions,
): RegionSettlements {
  const maxSites = options.maxSites ?? 14;
  const { cores, ownerByCell } = selectRegionCores(grid, regionSeed, peopleRecord.baseRecord, maxSites);
  const total = grid.size * grid.size;
  const landUseByCell = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    landUseByCell[i] = grid.isSea[i] ? LAND_USE_CODE.sea : LAND_USE_CODE.unsettled;
  }

  const elapsedYears = snapshot.elapsedYears;
  const activeCores = snapshot.alive ? cores.filter(core => core.foundedYear <= elapsedYears) : [];
  const { towns, camps, campIndices, foodAt, capacityAt, capacity: regionalCapacity, campCapacity } =
    regionalProvision(grid, ownerByCell, activeCores, peopleRecord, snapshot);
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
  const rankedTowns = towns.sort(
    (a, b) =>
      b.suitability.total * (1 + 0.5 * Number(b.isHarbour)) -
        a.suitability.total * (1 + 0.5 * Number(a.isHarbour)) || a.index - b.index,
  );
  const rankedCores = [...rankedTowns, ...camps];
  const alpha = snapshot.rankExponent;
  const rankWeights = rankedTowns.map((_, idx) => pow(idx + 1, -alpha));
  const campTarget = Math.round(desiredPop * campCapacity / Math.max(1, regionalCapacity));
  const settledTarget = desiredPop - campTarget;
  const urbanTarget = Math.round(settledTarget * Math.max(0.15, snapshot.urbanShare));
  const townHeads = allocatePopulation(rankedTowns.map(capacityAt), rankWeights, settledTarget);
  const urbanHeads = allocatePopulation(townHeads, rankWeights, urbanTarget);
  const wildCapacity = camps.map(capacityAt);
  const campHeads = allocatePopulation(wildCapacity, wildCapacity, campTarget);

  const sites: Omit<SettlementSite, 'tier'>[] = [];
  let totalArableHa = 0;
  let totalWoodHa = 0;
  let totalFoodCap = 0;

  for (let i = 0; i < rankedCores.length; i++) {
    const core = rankedCores[i]!;
    const rank = i + 1;
    const foraging = campIndices.has(core.index);
    const localHeads = foodAt(core);
    const siteFoodCap = capacityAt(core);
    const urbanPop = foraging ? campHeads[i - rankedTowns.length]! : urbanHeads[i]!;
    const ruralPop = foraging ? 0 : townHeads[i]! - urbanPop;
    if (urbanPop + ruralPop === 0) continue;

    const siteSeed = childOf(regionSeed, 'stand', core.index);
    const address = settlementPart(regionAddress, `settlement/${core.index}`);
    const fuel = core.woodHa > 0 || grid.woodWorth[core.cellIndex]! > 0;
    const camp = foraging ? campOf(peopleRecord, snapshot, urbanPop, core.centre, fuel) : undefined;
    const urbanRadiusM = camp?.radiusM ?? Math.max(85, Math.min(2600, Math.sqrt(urbanPop) * 14));

    if (!camp) totalArableHa += core.arableHa;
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
      isHarbour: core.isHarbour,
      isMining: !camp && core.isMining,
      suitability: core.suitability,
      hinterlandHa: core.hinterlandHa,
      arableHa: camp ? 0 : core.arableHa,
      pastureHa: camp ? 0 : core.pastureHa,
      woodHa: core.woodHa,
      populationCount: urbanPop,
      localFoodCapacityHeads: localHeads,
      foodCapacityHeads: siteFoodCap,
      ruralPopulationCount: ruralPop,
      urbanRadiusM,
      camp,
      why: camp ? camp.why : describeSuitability(core.suitability),
    });
  }

  const occupied = new Set(sites.filter(site => !site.camp).map(site => site.index));
  for (let i = 0; i < total; i++) {
    if (grid.isSea[i]) continue;
    const owner = ownerByCell[i]!;
    if (!occupied.has(owner)) continue;
    const soil = grid.soilWorth[i]!;
    const wood = grid.woodWorth[i]!;
    const slope = grid.slopeRatio[i]!;
    if (soil >= 0.25 && slope <= peopleRecord.baseRecord.environment.ploughMaxSlope + 0.14) {
      landUseByCell[i] = LAND_USE_CODE.arable;
    } else if (wood >= 0.35) {
      landUseByCell[i] = LAND_USE_CODE.wood;
    } else if (soil > 0) {
      landUseByCell[i] = LAND_USE_CODE.pasture;
    }
  }

  for (const site of sites) {
    if (site.camp) continue;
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

  const totalUrbanPopulationCount = sites.reduce((sum, s) => sum + (s.camp ? 0 : s.populationCount), 0);
  const totalRuralPopulationCount = sites.reduce((sum, s) => sum + s.ruralPopulationCount + (s.camp ? s.populationCount : 0), 0);
  const totalPopulationCount = totalUrbanPopulationCount + totalRuralPopulationCount;
  sites.sort((a, b) => Number(!!a.camp) - Number(!!b.camp) || b.populationCount - a.populationCount || a.rank - b.rank);
  const reportedSites = sites.map((site, index): SettlementSite => {
    const rank = index + 1;
    if (site.camp) return { ...site, rank, tier: 'camp' };
    const tier = tierForPopulation(site.populationCount, rank);
    return { ...site, rank, tier, why: `${tier} (rank ${rank}): ${site.why}` };
  });

  return {
    regionAddress,
    regionSeed,
    moment: snapshot.moment,
    elapsedYears,
    sites: reportedSites,
    ruins: [],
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
