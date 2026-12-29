import { succeeded } from '../../../../../core/result';
import type { Take } from '../../../../../universe/address/faces';
import { volumeAt } from '../gas/volume';
import { inGalaxy, nearestRegions } from '../reading';
import { childrenOf } from './children';
import { families } from './families';
import type { GasLevels, Nebulae } from './gives';

export function gasLevels(take: Take) {
  return inGalaxy<GasLevels>(take, (laws, { moment }) => succeeded({ gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc) }));
}

export function nebulae(take: Take) {
  return inGalaxy<Nebulae>(take, (laws, { moment }, { galaxy }) => {
    const found = childrenOf(galaxy, families(laws, moment));
    if (!found.ok) return found;
    return succeeded({
      children: found.value,
      gas: (atPc, cellPc) => volumeAt(laws, moment, atPc, cellPc),
      near(middlePc, radiusPc, most) {
        return nearestRegions(found.value, middlePc, radiusPc, most).map(hit => hit.region);
      },
    });
  });
}
