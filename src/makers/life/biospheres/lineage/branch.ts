import { failed, succeeded, type Result } from '../../../../core/result';
import { recordOfBranch } from './bodies';
import type { Atlas } from './planet/places';
import type { LineageFault, LineageWorld } from './planet/setting';
import { traitsAt, type Traits } from './traits';
import { STEP_GYR, treeOf, type Branch, type Occupancy } from './tree';
import type { SpeciesRecord } from '../record';

export interface BranchAt {
  readonly branch: Branch;
  readonly bornGyr: number;
  readonly endedGyr: number | undefined;
  readonly endedWhy: string | undefined;
  readonly places: readonly string[];
  readonly traits: Traits;
  readonly record: SpeciesRecord;
}

const placesOf = (occupied: Occupancy, atlas: Atlas, branch: Branch) =>
  [...occupied.held.get(branch.guild) ?? []].filter(([, id]) => id === branch.id).map(([p]) => atlas.provinces[p]!.name);

export function branchAt(world: LineageWorld, atlas: Atlas, id: string, ageGyr: number): Result<BranchAt, LineageFault> {
  const occupied = treeOf(world, atlas).at(ageGyr), branch = occupied.branches.get(id);
  if (!branch) return failed({ kind: 'nothing-there', address: id, what: 'branch of the tree of life born by this date' });
  const end = occupied.endings.filter(e => e.id === id).at(-1), alive = placesOf(occupied, atlas, branch).length > 0;
  return succeeded({
    branch, bornGyr: branch.bornStep * STEP_GYR, endedGyr: !alive && end ? end.step * STEP_GYR : undefined, endedWhy: !alive ? end?.why : undefined,
    places: placesOf(occupied, atlas, branch), traits: traitsAt(world, atlas, occupied.branches, id, occupied.climate.ageGyr),
    record: recordOfBranch(world, atlas, occupied, branch),
  });
}

export function livingAt(world: LineageWorld, atlas: Atlas, ageGyr: number) {
  const occupied = treeOf(world, atlas).at(ageGyr);
  const living = [...occupied.held].flatMap(([, places]) => [...new Set(places.values())]);
  return {
    occupied,
    living: living.map(id => {
      const branch = occupied.branches.get(id)!;
      return { id, guild: branch.guild, parent: branch.parent, bornGyr: branch.bornStep * STEP_GYR, cause: branch.cause, places: placesOf(occupied, atlas, branch) };
    }),
  };
}
