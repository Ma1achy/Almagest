import { broken } from '../../core/result';
import { catalogueAddress } from '../../universe/catalogue/address';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';
import type { GalaxyAt } from '../../universe/address/index';
import type { Address } from '../../universe/interface';

export function addressOf(key: string): Address {
  const address = catalogueAddress(key);
  if (!address.ok) broken('The stored galaxy key comes from the catalogue: ' + key, RangeError);
  return address.value;
}
export const galaxyOf = (s: { obs: Pick<ObsState, 'universeAt'>; params: Pick<ProceduralGalaxyParams, 'seed'>; activeScenario: { id: string } }): GalaxyAt => s.obs.universeAt ? addressOf(s.obs.universeAt) : { scene: s.activeScenario.id, seed: s.params.seed };
