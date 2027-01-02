import { succeeded } from '../../../../../core/result';
import type { Take } from '../../../../../universe/address/faces';
import { volumeAt } from '../gas/volume';
import { inGalaxy, nearestRegions } from '../reading';
import { childrenOf, type Born } from './children';
import { families } from './families';
import { gasAtBirth } from './regions/birth-gas';
import { atOnce } from '../../slices';
import { nebulaLocation } from './location';
import type { GasLevels, Nebulae, NebulaPlace } from './gives';

export function gasLevels(take: Take) {
  return inGalaxy<GasLevels>(take, (laws, { moment }) => succeeded({ gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc) }));
}

export function nebulae(take: Take) {
  return inGalaxy<Nebulae>(take, (laws, { moment }, { galaxy }) => {
    const born: Born = new Map(), found = childrenOf(galaxy, families(laws, moment), born);
    if (!found.ok) return found;
    return succeeded({
      children: found.value,
      gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc),
      async birthGas(address) {
        const place = born.get(address), child = place && found.value.find(near => near.address === address);
        return child && gasAtBirth(place.family.laws, child, place.atKpc);
      },
      near(middlePc, radiusPc, most) {
        return nearestRegions(found.value, middlePc, radiusPc, most).map(hit => hit.region);
      },
    });
  });
}

export function nebulaPlaces(take: Take) {
  return inGalaxy<NebulaPlace>(take, (laws, { moment, address }, { galaxy }) => atOnce(nebulaLocation(laws, moment, address, galaxy)));
}
