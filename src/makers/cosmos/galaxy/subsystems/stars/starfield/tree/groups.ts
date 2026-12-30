import { MIN_STAR_MASS_SUNS } from '../../../../../../../universe/ages/stellar-track';
import { stellarMasses } from '../../../../physics/stars/masses';
import { PC_PER_KPC } from '../../../../../../../core/physics/frames/coordinates';
import { broken, failed, succeeded } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import { placeKey } from '../../../../../../../universe/address/place-key';
import { dwarf, redLight } from '../../../../../../../universe/systems/bodies';
import { VT_INTERIOR } from '../../../../../../../universe/web/lattice';
import { censusAt } from '../../../../laws/nebulae';
import { memberCount, memberStar, structuresAt } from '../../../../laws/structure/structures';
import type { GalaxyStructureChild } from '../../../../laws/types';
import { clusterPlace, type Family } from '../../../../physics/nebular/families';
import { brightestIn } from '../../../../physics/nebular/sources';
import { reading } from '../../../../physics/reading';
import type { StarCluster, TreeStar } from '../../gives';

const ORDINARY = 2 ** 30;
const BLOCK = VT_INTERIOR ** 2;

function group(galaxy: string, family: Family, child: GalaxyStructureChild,
  slot: number, generation: number, cluster: number, primary?: ReturnType<typeof brightestIn>): StarCluster {
  const young = child.kind === 'young-cluster';
  const atPc = (point: GalaxyStructureChild['centreKpc']) =>
    family.atPc(young ? family.frontKpc(point) : point, 'star', child.seed);
  const placeAt = (index: number) => clusterPlace(family.part, slot, generation, cluster, ORDINARY + index);
  const massSun = primary && child.stellarMassMsun - primary.massSun < MIN_STAR_MASS_SUNS ? primary.massSun : child.stellarMassMsun;
  const fieldMass = massSun - (primary?.massSun ?? 0);
  const other = { ...child, stellarMassMsun: fieldMass };
  const others = fieldMass > 0 ? memberCount(other) : 0;
  const count = others + Number(!!primary);
  const source = primary && dwarf(primary.massSun);
  const sourceLight = source ? redLight(source.radius, source.temperature) : 0;
  const remainingLight = child.lightLsunR * fieldMass / massSun;
  const fieldLight = child.lightLsunR * remainingLight / (remainingLight + sourceLight);
  const make = (index: number): TreeStar => {
    const place = placeAt(index);
    const member = memberStar(other, index);
    if (!member.ok) return broken('A member index within its cluster count always exists');
    const { positionKpc, massMsun, ageGyr, ironDex, lightLsunR } = member.value;
    return { address: placeKey({ galaxy, star: place }), place, atPc: atPc(positionKpc), massSun: massMsun, ageGyr, ironDex, lightLsunR };
  };
  let first = -1, stars: TreeStar[] = [];
  return {
    address: placeKey({ galaxy, star: placeAt(0), body: child.kind }), ageGyr: child.ageGyr,
    kind: young ? 'young-cluster' : 'globular-cluster', atPc: atPc(child.centreKpc), radiusPc: child.radiusKpc * PC_PER_KPC,
    first: primary?.place ?? placeAt(0), count, massSun, lightLsunR: child.lightLsunR,
    member(index): Answer<TreeStar> {
      if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
        return failed({ kind: 'nothing-there', address: galaxy, what: 'member ' + index + ' of this cluster' });
      }
      if (primary && index === 0) return succeeded({
        ...primary, address: placeKey({ galaxy, star: primary.place }), lightLsunR: child.lightLsunR - fieldLight,
      });
      const rank = index - Number(!!primary);
      const start = Math.floor(rank / BLOCK) * BLOCK;
      if (first !== start) {
        first = start;
        const block = Array.from({ length: Math.min(BLOCK, others - start) }, (_, i) => make(start + i));
        const light = block.reduce((sum, star) => sum + star.lightLsunR, 0);
        const share = block.length / others;
        const masses = stellarMasses(block, fieldMass * share);
        stars = block.map((star, i) => ({ ...star, massSun: masses[i]!,
          lightLsunR: fieldLight * share * star.lightLsunR / light }));
      }
      return succeeded(stars[rank - first]!);
    },
  };
}

export function groupsOf(galaxy: string, parts: readonly Family[]): Answer<StarCluster[]> {
  const groups: StarCluster[] = [];
  for (const family of parts) {
    const { laws, history, moment } = family;
    const old = reading(structuresAt(history, moment, ['globular-cluster']));
    if (!old.ok) return old;
    for (const [i, child] of old.value.entries()) {
      if (child.ageGyr > 0) groups.push(group(galaxy, family, child, -1, 0, i));
    }
    const census = reading(censusAt(laws, moment));
    if (!census.ok) return census;
    if (!census.value) continue;
    const young = reading(structuresAt(laws, moment, ['young-cluster']));
    if (!young.ok) return young;
    let index = 0;
    for (const region of census.value.regions) {
      const complex = census.value.complexes[region.complex]!;
      for (const member of region.members) {
        const primary = brightestIn(family, complex, [member]);
        groups.push(group(galaxy, family, young.value[index++]!, complex.slot, complex.generation, member.k, primary));
      }
    }
  }
  return succeeded(groups);
}

export function inGroup(group: StarCluster, rank: number, address: string): Answer<TreeStar> {
  const first = group.first[4];
  if (rank === first) return group.member(0);
  const base = clusterPlace(0, 0, 0, 0, ORDINARY)[4];
  const index = rank - base + Number(first < base);
  if (rank < base) return failed({ kind: 'nothing-there', address, what: 'cluster member' });
  return group.member(index);
}
