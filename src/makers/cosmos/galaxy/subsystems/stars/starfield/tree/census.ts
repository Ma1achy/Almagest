import { glowingRegions } from './regions';
import { failed, succeeded } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import type { Moment } from '../../../../../../../universe/time/clock';
import type { GalaxyLaws } from '../../../../laws/face';
import { families } from '../../../../physics/nebular/families';
import { starCountOf } from '../../../../scene/crowd';
import type { StarCell, StellarSum, TreeStar, StellarBranches } from '../../gives';
import { countedBlock, ownerOf, totalOf, type StarBlocks } from './blocks';
import { groupsOf, resolvedSum } from './groups';
import { clusterIndex, drifterIn, faintIn, starIn } from './lookup';
import { population, type BrightPositions } from './population';

export interface StellarRoot {
  readonly rest: StellarSum;
  readonly positions: BrightPositions;
  // source: starfield/cells.ts, a thin cell holds stars of its own only beside a cluster or a region, x, y, z and radius of each
  readonly anchors: Float64Array;
}

export interface StellarPath {
  readonly root: StellarRoot;
  block: StellarBranches['block'];
  faint(place: TreeStar['place'], address: string): Answer<TreeStar>;
}

interface PointSource {
  root?: StellarRoot;
  parts(): ReturnType<typeof families>;
  bright(): StellarSum & BrightPositions;
  anchors(): Float64Array;
}

function remaining(laws: GalaxyLaws, resolved: StellarSum): Answer<StellarSum & { rest: StellarSum }> {
  const massSun = laws.record.causes.stellarMassMsun;
  const lightLsunR = laws.record.rBandLightLsun;
  const count = Math.round(starCountOf(laws.structure));
  const rest = { count: count - resolved.count, massSun: massSun - resolved.massSun, lightLsunR: lightLsunR - resolved.lightLsunR };
  if (!(rest.massSun > 0 && rest.lightLsunR > 0 && Number.isSafeInteger(rest.count) && rest.count > 0)) {
    return failed({ kind: 'outside-law', law: 'star-tree', says: 'Check the cluster and galaxy mass, number and r-band light budgets.' });
  }
  return succeeded({ count, massSun, lightLsunR, rest });
}

function resolvedBlock(cells: readonly StarCell[], base?: readonly TreeStar[]) {
  return countedBlock((level, x, y, z) => {
    if (!level && base) return base;
    const owner = ownerOf(cells, level, x, y, z);
    if (!owner) return [];
    return owner.resolved().filter(({ place }) =>
      place[0] === level && place[1] === x && place[2] === y && place[3] === z);
  });
}

export function census(galaxy: string, laws: GalaxyLaws, seed: number, moment: Moment, field: StarBlocks): Answer<StellarBranches>;
export function census(galaxy: string, laws: GalaxyLaws, seed: number, moment: Moment, field: StarBlocks, point: PointSource): Answer<StellarPath>;
export function census(galaxy: string, laws: GalaxyLaws, seed: number, moment: Moment, field: StarBlocks, point?: PointSource) {
  const drifter = (address: string) => drifterIn(galaxy, seed, moment, field.unitPc, address);
  if (point) {
    if (!point.root) {
      const positions = point.bright();
      const resolved = resolvedSum(positions, point.parts());
      if (!resolved.ok) return resolved;
      const budget = remaining(laws, resolved.value);
      if (!budget.ok) return budget;
      point.root = { positions, rest: budget.value.rest, anchors: point.anchors() };
    }
    const cells = population(galaxy, laws, field, point.root.rest, drifter, [], moment, point.root.positions);
    return succeeded<StellarPath>({ root: point.root, block: resolvedBlock(cells), faint: (place, address) => faintIn(cells, place, address) });
  }
  const parts = families(laws, moment);
  const groups = groupsOf(galaxy, parts);
  if (!groups.ok) return groups;
  const clusters = groups.value;
  const index = clusterIndex(clusters);
  let regions: ReturnType<typeof glowingRegions> | undefined;
  const base = field.block(0, 0, 0, 0);
  if (!base.ok) return base;
  const resolved = totalOf([base.value, ...clusters]);
  const budget = remaining(laws, resolved);
  if (!budget.ok) return budget;
  const { count, massSun, lightLsunR, rest } = budget.value;
  const cells = population(galaxy, laws, field, rest, drifter, base.value.stars, moment);
  const block = resolvedBlock(cells, base.value.stars);
  return succeeded<StellarBranches>({
    block, cells, clusters, count, massSun, lightLsunR,
    regions: () => regions ??= glowingRegions(galaxy, parts, clusters),
    star: address => starIn(galaxy, field, block, cells, index, address),
    drifter,
  });
}
