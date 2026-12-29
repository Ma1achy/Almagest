import type { StarPlace } from '../../../../../universe/address';
import { placeOfCensus } from '../../laws/nebulae';
import { eachHeavyStar, type Complex, type Member } from './census';
import { starLife } from './chain';
import { clusterPlace, type Family } from './families';

export function brightestIn(family: Family, complex: Complex, members: readonly Member[]) {
  const seed = family.laws.structure.gas!.frame.params.seed;
  let primary: { massSun: number; member: Member; place: StarPlace } | undefined;
  for (const member of members) {
    eachHeavyStar(seed, complex, member.k, member.msun, (massSun, index) => {
      if (member.ageMyr >= starLife(massSun) || primary && primary.massSun >= massSun) return;
      primary = { massSun, member, place: clusterPlace(family.part, complex.slot, complex.generation, member.k, index) };
    });
  }
  if (!primary) return;
  const { massSun, member, place } = primary;
  const position = placeOfCensus(family.laws, member.at, family.moment);
  return { massSun, place, atPc: family.atPc(family.frontKpc(position), 'star', seed), ageGyr: member.ageMyr / 1000, ironDex: complex.logZ };
}
