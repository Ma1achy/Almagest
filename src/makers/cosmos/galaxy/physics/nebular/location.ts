import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import type { Moment } from '../../../../../universe/time/clock';
import type { GalaxyLaws } from '../../laws/face';
import { nebulaChildren, planetaryPositionKpc } from '../../laws/nebula-children';
import { selectedCensusSteps } from '../../laws/nebulae';
import { planetaryLocation } from '../planetary/population';
import { reading } from '../reading';
import { selectedBirths } from './census-selection';
import { nebulaAddress, nebulaPosition } from './children';
import { CLUSTER_RANK, families } from './families';
import type { NebulaPlace } from './gives';
import { brightestIn } from './sources';

export function* nebulaLocation(laws: GalaxyLaws, moment: Moment, address: string, galaxy = laws.record.address): Generator<void, Answer<NebulaPlace>> {
  const absent = failed({ kind: 'nothing-there', address, what: 'nebula at this date' });
  const place = placeParts(address);
  if (!place.ok || place.value.galaxy !== galaxy || !place.value.star || place.value.ground || place.value.thing) return absent;
  const { star, body } = place.value, [level, slot, generation, , rank] = star, seed = rank;
  const parts = families(laws, moment);
  if (body === 'pillars') return failed({ kind: 'part-not-in-yet', what: 'pillars' });
  if (body === 'hii-region') {
    const family = parts[level - 1];
    if (!family || slot < 0 || rank < CLUSTER_RANK) return absent;
    const census = reading(yield* selectedCensusSteps(family.laws, moment, slot));
    if (!census.ok) return census;
    if (!census.value || census.value.complexes[0]?.generation !== generation) return absent;
    const found = census.value;
    const { complexes, regions } = found;
    const children = [...nebulaChildren(family.laws, moment, new Set([body]), null, { complexes, regions })];
    for (const [index, region] of found.regions.entries()) {
      const child = children[index]!;
      const source = brightestIn(family, found.complexes[region.complex]!, region.members);
      if (!source || source.massSun !== child.progenitorMassMsun) {
        return failed({ kind: 'outside-law', law: 'nebulae', says: 'Check the ionising star against the cluster census.' });
      }
      if (nebulaAddress(galaxy, family.part, body, child.seed, source.place) === address)
        return succeeded({ atPc: nebulaPosition(family, body, child.positionKpc, child.seed), radiusPc: child.radiusPc });
    }
    return absent;
  }
  if (body !== 'planetary-nebula' && body !== 'dark-cloud' && body !== 'wind-bubble' && body !== 'supernova-remnant') return absent;
  const family = parts[generation];
  if (!family || nebulaAddress(galaxy, family.part, body, seed) !== address) return absent;
  switch (body) {
    case 'planetary-nebula': {
      const structure = family.laws.structure;
      const shell = yield* planetaryLocation(structure, seed);
      if (!shell) return absent;
      const position = planetaryPositionKpc(shell.at, structure.units.kpcPerUnit);
      return succeeded({ atPc: nebulaPosition(family, body, position, seed), radiusPc: shell.radiusPc });
    }
    case 'dark-cloud': case 'wind-bubble': case 'supernova-remnant': {
      const selection = selectedBirths(body, family.laws.record.seed, seed);
      const census = reading(yield* selectedCensusSteps(family.laws, moment, selection));
      if (!census.ok) return census;
      const children = [...nebulaChildren(family.laws, moment, new Set([body]), census.value, null)];
      const found = children.find(child => child.seed === seed);
      return found ? succeeded({ atPc: nebulaPosition(family, body, found.positionKpc, seed), radiusPc: found.radiusPc }) : absent;
    }
  }
}
