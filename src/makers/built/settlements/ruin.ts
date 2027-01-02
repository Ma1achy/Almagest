import { elapsedYearsBetween, momentAtElapsedYears } from './units';
import type { WorldCivilisation } from './world';

export function formerTownAt(world: WorldCivilisation, address: string) {
  for (const region of world.regions) {
    const ruin = region.settlements.ruins.find(site => site.address === address);
    const before = region.settlements.beforeAbandonment;
    if (!ruin || !before) continue;
    const { record } = world;
    const abandoned = momentAtElapsedYears(record.originMoment, ruin.abandonedYear);
    const town = region.town(ruin.formerSite);
    return { region, town, ruin, abandoned, grid: region.grid, routes: region.formerRoutes };
  }
}

export function ruinOf(world: WorldCivilisation, address: string) {
  const former = formerTownAt(world, address);
  if (!former) return undefined;
  const { town, ruin, abandoned, grid, routes } = former;
  const wellDepthM = grid.wellDepthM[ruin.formerSite.cellIndex]!;
  return {
    address, status: 'ruins' as const, centre: ruin.centre, elevationM: ruin.elevationM,
    moment: String(world.snapshot.moment), heads: 0, localFoodCapacityHeads: 0, roads: [], streets: 0,
    waterDistanceM: grid.distToFreshWaterM[ruin.formerSite.cellIndex],
    ...Number.isFinite(wellDepthM) && { wellDepthM },
    abandoned: String(abandoned), yearsAbandoned: elapsedYearsBetween(world.snapshot.moment, abandoned),
    formerTown: {
      streets: town.streets.length, footprintM2: town.totalFootprintM2, plots: town.plots.length, residents: town.totalResidents,
      roads: routes?.routes.filter(route => route.fromAddress === address || route.toAddress === address).map(route => route.kind),
      missingRoads: routes?.missing.filter(route => route.fromAddress === address || route.toAddress === address),
    },
    remainingBuildings: { kind: 'part-not-in-yet', what: 'building decay after abandonment' },
    why: ruin.why,
  };
}
