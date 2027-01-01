import { failed, type Result } from '../../core/result';
import type { AgeFault, AgeState } from '../ages/face';
import type { Common } from '../common';
import type { Address, GalaxyRecord, RecordFault } from '../interface';
import type { Moment } from '../time/clock';
import type { CatalogueCauses } from './cosmology';

interface CatalogueQuestion { seed: number; causes?: CatalogueCauses; how: Common; address: Address }
export interface CatalogueRecordAsk extends CatalogueQuestion { now: { eta: number } }
export interface CatalogueAgeAsk extends CatalogueQuestion { moment: Moment }

export type RecordAnswer = Result<GalaxyRecord, RecordFault>;
export type GalaxyAge = Result<AgeState, AgeFault>;
export interface CatalogueReader {
  record(ask: CatalogueRecordAsk): Promise<RecordAnswer>;
  age(ask: CatalogueAgeAsk): Promise<GalaxyAge>;
}

type NoReader = Extract<RecordFault, { kind: 'no-reader' }>;
let read: CatalogueReader | undefined;
export function supplyCatalogue(reader: CatalogueReader | undefined): void { read = reader; }

const without = (address: Address, what: string): Result<never, NoReader> => failed({ kind: 'no-reader', address, message: `Nobody here was given a way to read ${what} from the catalogue` });

export const readCatalogueRecord = async (ask: CatalogueRecordAsk): Promise<RecordAnswer> => read ? read.record(ask) : without(ask.address, 'the record of a galaxy');
export const readGalaxyAge = async (ask: CatalogueAgeAsk): Promise<GalaxyAge> => read ? read.age(ask) : without(ask.address, 'the age of a galaxy');
