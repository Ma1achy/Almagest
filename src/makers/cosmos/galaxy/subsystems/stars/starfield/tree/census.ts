import { glowingRegions } from './regions';
import { failed, succeeded } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import type { Moment } from '../../../../../../../universe/time/clock';
import type { GalaxyLaws } from '../../../../laws/face';
import { families } from '../../../../physics/nebular/families';
import { starCountOf } from '../../../../scene/crowd';
import type { StellarBranches } from '../../gives';
import { countedBlock, ownerOf, totalOf, type StarBlocks } from './blocks';
import { groupsOf } from './groups';
import { clusterIndex, drifterIn, starIn } from './lookup';
import { population } from './population';

export function census(galaxy: string, laws: GalaxyLaws, seed: number, moment: Moment, field: StarBlocks): Answer<StellarBranches> {
  const parts = families(laws, moment);
  const groups = groupsOf(galaxy, parts);
  if (!groups.ok) return groups;
  const clusters = groups.value;
  const index = clusterIndex(clusters);
  let regions: ReturnType<typeof glowingRegions> | undefined;
  const drifter = (address: string) => drifterIn(galaxy, seed, moment, field.unitPc, address);
  const base = field.block(0, 0, 0, 0);
  if (!base.ok) return base;
  const resolved = totalOf([base.value, ...clusters]);
  const massSun = laws.record.causes.stellarMassMsun;
  const lightLsunR = laws.record.rBandLightLsun;
  const count = Math.round(starCountOf(laws.structure));
  const rest = { count: count - resolved.count, massSun: massSun - resolved.massSun, lightLsunR: lightLsunR - resolved.lightLsunR };
  if (!(rest.massSun > 0 && rest.lightLsunR > 0 && Number.isSafeInteger(rest.count) && rest.count > 0)) {
    return failed({ kind: 'outside-law', law: 'star-tree', says: 'Check the cluster and galaxy mass, number and r-band light budgets.' });
  }
  const cells = population(galaxy, laws, field, rest, drifter, base.value.stars, moment);
  const block = countedBlock((level, x, y, z) => {
    if (!level) return base.value.stars;
    const owner = ownerOf(cells, level, x, y, z);
    if (!owner) return [];
    return owner.resolved().filter(({ place }) =>
      place[0] === level && place[1] === x && place[2] === y && place[3] === z);
  });
  return succeeded({
    block, cells, clusters, count, massSun, lightLsunR,
    regions: () => regions ??= glowingRegions(galaxy, parts, clusters),
    star: address => starIn(galaxy, field, block, cells, index, address),
    drifter,
  });
}
