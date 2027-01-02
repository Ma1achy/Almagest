import type { UniverseAsked } from '../../../../universe/address/faces';
import { isMilkyWay } from '../../../../universe/address/home';
import { BASE_GALAXY_RECORDS, MILKY_WAY_RECORD } from './records';
import type { GalaxyLawRecord } from './types';

export const designKey = (address: string) => 'galaxy-design.' + address;

export function designedRecord(universe: UniverseAsked, address: string): GalaxyLawRecord | undefined {
  const chosen = universe.how.systems?.[designKey(address)];
  const design = chosen !== undefined ? BASE_GALAXY_RECORDS[chosen] : isMilkyWay(universe, address) ? MILKY_WAY_RECORD : undefined;
  return design && { ...design, address };
}
