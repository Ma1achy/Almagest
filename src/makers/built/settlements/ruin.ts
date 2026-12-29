import { buildTownAt } from './town';
import { elapsedYearsBetween, momentAtElapsedYears } from './units';
import type { WorldCivilisation } from './world';

export function formerTownAt(world: WorldCivilisation, address: string) {
  for (const region of world.regions) {
    const ruin = region.settlements.ruins.find(site => site.address === address);
    const before = region.settlements.beforeAbandonment;
    if (!ruin || !before) continue;
    const { record } = world;
    const abandoned = momentAtElapsedYears(record.originMoment, ruin.abandonedYear);
    const town = buildTownAt(ruin.formerSite, region.grid, record, before);
    return { town, ruin, abandoned };
  }
}

export function ruinOf(world: WorldCivilisation, address: string) {
  const former = formerTownAt(world, address);
  if (!former) return undefined;
  const { town, ruin, abandoned } = former;
  return {
    address, status: 'ruins' as const, centre: ruin.centre, elevationM: ruin.elevationM,
    abandoned: String(abandoned), yearsAbandoned: elapsedYearsBetween(world.snapshot.moment, abandoned),
    formerTown: { footprintM2: town.totalFootprintM2, plots: town.plots.length, residents: town.totalResidents },
    remainingBuildings: { kind: 'part-not-in-yet', what: 'building decay after abandonment' },
    why: ruin.why,
  };
}
