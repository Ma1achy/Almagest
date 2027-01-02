import type { UniverseAsked } from '../../../../universe/address/faces';
import { isMilkyWay } from '../../../../universe/address/home';
import { baseGalaxyRecordAt, milkyWayRecord } from './records';
import type { GalaxyLawRecord } from './types';

export const designKey = (address: string) => 'galaxy-design.' + address;

export function designedRecord(universe: UniverseAsked, address: string): GalaxyLawRecord | undefined {
  const chosen = universe.how.systems?.[designKey(address)];
  const design = chosen !== undefined ? baseGalaxyRecordAt(chosen) : isMilkyWay(universe, address) ? milkyWayRecord() : undefined;
  return design && { ...design, address };
}
