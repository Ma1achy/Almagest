import * as det from '../../../../../../../core/math/det';
import { MIN_STAR_MASS_SUNS } from '../../../../../../../universe/ages/stellar-track';
import { stellarMasses } from '../../../../physics/stars/masses';
import { PC_PER_KPC } from '../../../../../../../core/physics/frames/coordinates';
import { broken, failed, succeeded } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import { placeKey } from '../../../../../../../universe/address/place-key';
import { dwarf, redLight } from '../../../../../../../universe/systems/bodies';
import { VT_INTERIOR } from '../../../../../../../universe/web/lattice';
import { censusAt } from '../../../../laws/nebulae';
import { memberCount, memberStar, structuresAt, youngCluster } from '../../../../laws/structure/structures';
import type { GalaxyStructureChild } from '../../../../laws/types';
import { clusterPlace, type Family } from '../../../../physics/nebular/families';
import { brightestIn } from '../../../../physics/nebular/sources';
import { reading } from '../../../../physics/reading';
import type { StarCluster, StellarSum, TreeStar } from '../../gives';

const ORDINARY = det.whole(2, 30);
const BLOCK = (VT_INTERIOR * VT_INTERIOR);

function groupBudget(child: GalaxyStructureChild, primary?: ReturnType<typeof brightestIn>) {
  const massSun = primary && child.stellarMassMsun - primary.massSun < MIN_STAR_MASS_SUNS ? primary.massSun : child.stellarMassMsun;
  const fieldMass = massSun - (primary?.massSun ?? 0);
  const other = { ...child, stellarMassMsun: fieldMass };
  const others = fieldMass > 0 ? memberCount(other) : 0;
  const count = others + Number(!!primary);
  return { count, massSun, fieldMass, other, others };
}

function group(galaxy: string, family: Family, child: GalaxyStructureChild,
  slot: number, generation: number, cluster: number, primary?: ReturnType<typeof brightestIn>): StarCluster {
  const young = child.kind === 'young-cluster';
  const atPc = (point: GalaxyStructureChild['centreKpc']) =>
    family.atPc(young ? family.frontKpc(point) : point, 'star', child.seed);
  const placeAt = (index: number) => clusterPlace(family.part, slot, generation, cluster, ORDINARY + index);
  const { count, massSun, fieldMass, other, others } = groupBudget(child, primary);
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

type VisitGroup = (family: Family, child: GalaxyStructureChild, slot: number, generation: number,
  cluster: number, primary?: ReturnType<typeof brightestIn>) => void;

function visitGroups(parts: readonly Family[], visit: VisitGroup, wanted?: TreeStar['place']): Answer<void> {
  for (const family of parts) {
    if (wanted && wanted[0] !== clusterPlace(family.part, 0, 0, 0, 0)[0]) continue;
    const { laws, history, moment } = family;
    const old = wanted && wanted[1] !== -1 ? succeeded([]) : reading(structuresAt(history, moment, ['globular-cluster']));
    if (!old.ok) return old;
    for (const [i, child] of old.value.entries()) {
      if (wanted && (wanted[1] !== -1 || wanted[2] !== 0 || wanted[3] !== i)) continue;
      if (child.ageGyr > 0) visit(family, child, -1, 0, i);
      if (wanted) return succeeded(undefined);
    }
    if (wanted && wanted[1] < 0) continue;
    const census = reading(censusAt(laws, moment, wanted?.[1] ?? 'regions'));
    if (!census.ok) return census;
    if (!census.value) continue;
    for (const region of census.value.regions) {
      const complex = census.value.complexes[region.complex]!;
      for (const member of region.members) {
        if (wanted && (wanted[1] !== complex.slot || wanted[2] !== complex.generation || wanted[3] !== member.k)) continue;
        const primary = brightestIn(family, complex, [member]);
        visit(family, youngCluster(laws, moment, complex, member), complex.slot, complex.generation, member.k, primary);
        if (wanted) return succeeded(undefined);
      }
    }
  }
  return succeeded(undefined);
}

export function resolvedSum(base: StellarSum, parts: readonly Family[]): Answer<StellarSum> {
  let { count, massSun, lightLsunR } = base;
  const result = visitGroups(parts, (_, child, _slot, _generation, _cluster, primary) => {
    const sum = groupBudget(child, primary);
    count += sum.count;
    massSun += sum.massSun;
    lightLsunR += child.lightLsunR;
  });
  return result.ok ? succeeded({ count, massSun, lightLsunR }) : result;
}

export function groupsOf(galaxy: string, parts: readonly Family[], wanted?: TreeStar['place']): Answer<StarCluster[]> {
  const groups: StarCluster[] = [];
  const result = visitGroups(parts, (...args) => groups.push(group(galaxy, ...args)), wanted);
  return result.ok ? succeeded(groups) : result;
}

export function inGroup(group: StarCluster, rank: number, address: string): Answer<TreeStar> {
  const first = group.first[4];
  if (rank === first) return group.member(0);
  const base = clusterPlace(0, 0, 0, 0, ORDINARY)[4];
  const index = rank - base + Number(first < base);
  if (rank < base) return failed({ kind: 'nothing-there', address, what: 'cluster member' });
  return group.member(index);
}
