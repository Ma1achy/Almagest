import { failed, succeeded } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import { placeKey } from '../../../../../../../universe/address/place-key';
import { censusAt, nebulaeAt } from '../../../../laws/nebulae';
import type { Family } from '../../../../physics/nebular/families';
import { brightestIn } from '../../../../physics/nebular/sources';
import { reading } from '../../../../physics/reading';
import type { GlowingRegion, StarCluster } from '../../gives';
import { totalOf } from './blocks';

export function glowingRegions(galaxy: string, parts: readonly Family[], clusters: readonly StarCluster[]): Answer<GlowingRegion[]> {
  const young = clusters.filter(group => group.kind === 'young-cluster');
  const rows: GlowingRegion[] = [];
  let next = 0;
  for (const family of parts) {
    const { laws, moment } = family;
    const census = reading(censusAt(laws, moment, 'regions'));
    if (!census.ok) return census;
    if (!census.value) continue;
    const fronts = reading(nebulaeAt(laws, moment, ['hii-region']));
    if (!fronts.ok) return fronts;
    for (const [index, region] of census.value.regions.entries()) {
      const complex = census.value.complexes[region.complex]!;
      const source = brightestIn(family, complex, region.members);
      const front = fronts.value[index];
      const members = young.slice(next, next + region.members.length);
      next += members.length;
      if (!front || front.ageMyr === undefined || front.hAlphaErgPerS === undefined || !source ||
          members.length !== region.members.length || !members.some(group => group.first.every((v, i) => v === source.place[i]))) {
        return failed({ kind: 'outside-law', law: 'star-tree', says: 'Match each glowing region to the clusters and ionising star at its date.' });
      }
      rows.push({
        address: placeKey({ galaxy, star: source.place, body: front.kind }),
        source: placeKey({ galaxy, star: source.place }),
        atPc: family.atPc(family.frontKpc(front.positionKpc), 'gas', front.seed),
        radiusPc: front.radiusPc, ageMyr: front.ageMyr, hAlphaErgPerS: front.hAlphaErgPerS,
        stars: totalOf(members), clusters: members.map(group => group.address),
      });
    }
  }
  return succeeded(rows);
}
