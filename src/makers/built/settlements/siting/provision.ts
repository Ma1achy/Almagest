import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import { wildFoodByCore } from './foraging';
import type { CandidateCore } from './suitability';
import type { RegionGrid } from './terrain';

export function regionalProvision(grid: RegionGrid, ownerByCell: Int32Array, cores: readonly CandidateCore[],
  people: WorldPeopleRecord, snapshot: CivilisationSnapshot) {
  const farming = snapshot.development.active.has('farming');
  const camps = cores.filter(core => people.origin === 'native' && (!farming || core.arableHa === 0 && !core.isHarbour));
  const campIndices = new Set(camps.map(core => core.index));
  const towns = cores.filter(core => !campIndices.has(core.index));
  const cultivated = new Set(towns.map(core => core.index));
  const wildFood = wildFoodByCore(grid, camps, people.plan.wildFoodHeadsPerHa, index => !cultivated.has(ownerByCell[index]!));
  const foodAt = (core: CandidateCore): number => {
    if (campIndices.has(core.index)) return wildFood.get(core.index) ?? 0;
    const fishHeads = core.isHarbour ? 450 * (0.4 + people.baseRecord.food.fish * 4) : 0;
    return Math.floor((core.arableHa + core.pastureHa * 0.35) / Math.max(0.04, snapshot.landPerHeadHa) + fishHeads);
  };
  return { towns, camps, campIndices, foodAt, capacityAt: foodAt,
    capacity: cores.reduce((sum, core) => sum + foodAt(core), 0),
    campCapacity: camps.reduce((sum, core) => sum + foodAt(core), 0),
  };
}
