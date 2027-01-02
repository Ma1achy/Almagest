import { designedRecord } from '../../makers/cosmos/galaxy/laws/designed';
import { defaultCosmology } from '../../core/physics/cosmology';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { drawnSeed } from '../../universe/address/index';
import type { UniverseAsked } from '../../universe/address/faces';
import { isMilkyWay } from '../../universe/address/home';
import { keyOf } from '../../universe/rows';
import type { GalaxyRecord } from '../../universe/interface';
import { galaxyScene, tiered } from './scene';

export const withHome = (universe: UniverseAsked, key: string, params: ProceduralGalaxyParams): ProceduralGalaxyParams =>
  isMilkyWay(universe, key) ? { ...params, solarNeighbourhood: true, sun: true } : params;

export function paramsOf({ seed, how }: UniverseAsked, { galaxy, address }: Pick<GalaxyRecord, 'galaxy' | 'address'>, eta: number, law = defaultCosmology()): ProceduralGalaxyParams {
  const key = keyOf(address), designed = designedRecord({ seed, how }, key)?.drawn;
  const made = designed ? tiered(structuredClone(designed), 'desktop_96k') : galaxyScene(galaxy, drawnSeed(seed, address), undefined, eta, law);
  return withHome({ seed, how }, key, made);
}
