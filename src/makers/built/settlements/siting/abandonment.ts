import type { Fall } from '../development';
import type { CivilisationSnapshot } from '../people';
import type { LandUseKind, RegionSettlements, RuinSite, SettlementSite } from './sites';
import type { RegionGrid } from './terrain';

export function abandonedRegion(grid: RegionGrid, occupied: RegionSettlements, before: CivilisationSnapshot,
  now: CivilisationSnapshot, fall: Fall, cover: Readonly<Record<LandUseKind, number>>): RegionSettlements {
  const landUseByCell = Uint8Array.from(grid.isSea, sea => sea ? cover.sea : cover.unsettled);
  const ruins: RuinSite[] = [];
  for (const site of occupied.sites) {
    const populationAtAbandonment = site.populationCount + site.ruralPopulationCount;
    if (populationAtAbandonment === 0) continue;
    landUseByCell[site.cellIndex] = cover.ruin;
    const { address, index, siteSeed, cellIndex, centre, elevationM, foundedYear } = site;
    ruins.push({
      address, index, siteSeed, cellIndex, centre, elevationM, foundedYear,
      abandonedYear: fall.years, populationAtAbandonment, formerSite: site, radiusM: site.urbanRadiusM,
      why: `abandoned in year ${fall.years.toFixed(0)}: ${fall.cause}`,
    });
  }
  return {
    regionAddress: occupied.regionAddress, regionSeed: occupied.regionSeed, moment: now.moment,
    elapsedYears: now.elapsedYears, sites: [], ruins, beforeAbandonment: before,
    ownerByCell: new Int32Array(grid.isSea.length).fill(-1), landUseByCell, totalPopulationCount: 0,
    totalUrbanPopulationCount: 0, totalRuralPopulationCount: 0, totalFoodCapacityHeads: 0,
    totalArableHa: 0, totalWoodHa: 0, rankExponentApplied: occupied.rankExponentApplied,
  };
}

export function occupiedRegion(region: RegionSettlements): RegionSettlements {
  return region.beforeAbandonment ? { ...region, sites: region.ruins.map(ruin => ruin.formerSite) } : region;
}

export function surveyedRegion(region: RegionSettlements, sites: readonly SettlementSite[]): RegionSettlements {
  if (!region.beforeAbandonment) return { ...region, sites };
  const ruins = region.ruins.map((ruin, index) => ({ ...ruin, formerSite: sites[index]! }));
  return { ...region, ruins };
}
