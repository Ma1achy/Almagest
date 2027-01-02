import type { Common } from '../../../../universe/common';
import { BASE_GALAXY_RECORDS } from './records';
import type { GalaxyLawRecord } from './types';

export const designKey = (address: string) => 'galaxy-design.' + address;

export function designedRecord(how: Common, address: string): GalaxyLawRecord | undefined {
  const chosen = how.systems?.[designKey(address)];
  const design = chosen === undefined ? undefined : BASE_GALAXY_RECORDS[chosen];
  return design && { ...design, address };
}
