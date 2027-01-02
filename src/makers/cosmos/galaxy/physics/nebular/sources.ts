import type { StarPlace } from '../../../../../universe/address';
import { placeOfCensus } from '../../laws/birth-place';
import type { Complex, Member } from './census';
import { clusterPlace, type Family } from './families';

export function brightestIn(family: Family, complex: Complex, members: readonly Member[]) {
  const seed = family.laws.structure.gas!.frame.params.seed;
  let primary: { massSun: number; member: Member; place: StarPlace } | undefined;
  for (const member of members) {
    if (member.rank < 0 || primary && primary.massSun >= member.star) continue;
    const place = clusterPlace(family.part, complex.slot, complex.generation, member.k, member.rank);
    primary = { massSun: member.star, member, place };
  }
  if (!primary) return;
  const { massSun, member, place } = primary;
  const position = placeOfCensus(family.laws, member.at, family.moment);
  return { massSun, place, atPc: family.atPc(family.frontKpc(position), 'star', seed), ageGyr: member.ageMyr / 1000, ironDex: complex.logZ };
}
