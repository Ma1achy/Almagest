import type { Result } from '../../core/result';
import { stateAt, type AgeFault, type AgeState } from '../ages/face';
import type { Common } from '../common';
import type { Address, GalaxyRecord, RecordFault } from '../interface';
import type { Moment } from '../time/clock';
import type { CatalogueCauses } from './cosmology';
import type { Sky } from './index';

interface CatalogueQuestion { seed: number; causes?: CatalogueCauses; address: Address }
export interface CatalogueRecordAsk extends CatalogueQuestion { now: { eta: number } }
export interface CatalogueAgeAsk extends CatalogueQuestion { how: Common; moment: Moment }

type RecordAnswer = Result<GalaxyRecord, RecordFault>;
export type GalaxyAge = Result<AgeState, AgeFault>;
export interface CatalogueReader {
  record(ask: CatalogueRecordAsk): Promise<RecordAnswer>;
  age(ask: CatalogueAgeAsk): Promise<GalaxyAge>;
}

let read: CatalogueReader | undefined;
export function supplyCatalogue(reader: CatalogueReader): void { read = reader; }

export async function readCatalogueRecord(ask: CatalogueRecordAsk, local: () => Sky): Promise<RecordAnswer> {
  return read ? read.record(ask) : local().recordNow(ask.address, ask.now.eta);
}

export async function readGalaxyAge(ask: CatalogueAgeAsk, local: () => Sky): Promise<GalaxyAge> {
  return read ? read.age(ask) : stateAt({ sky: local(), address: ask.address, how: ask.how }, ask.moment);
}
