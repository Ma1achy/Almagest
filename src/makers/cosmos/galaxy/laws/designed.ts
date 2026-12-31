import type { Common } from '../../../../universe/common';
import { chosenDesign } from '../../../../universe/address/design';
import { BASE_GALAXY_RECORDS } from './records';
import type { GalaxyLawRecord } from './types';

export function designedRecord(how: Common, address: string): GalaxyLawRecord | undefined {
  const chosen = chosenDesign(how, address);
  const design = chosen === undefined ? undefined : BASE_GALAXY_RECORDS[chosen];
  return design && { ...design, address };
}
