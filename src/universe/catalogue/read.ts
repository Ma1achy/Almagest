import type { Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import { nextTurn } from '../../core/workers/turn';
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

// source: 4 ms page budget, half of it for the last date and the handoff
const DATES_MS = 2;
let read: CatalogueReader | undefined;
let lastDate: Promise<unknown> = Promise.resolve(), until = 0;
export function supplyCatalogue(reader: CatalogueReader): void { read = reader; }

export async function readCatalogueRecord(ask: CatalogueRecordAsk, local: () => Sky): Promise<RecordAnswer> {
  return read ? read.record(ask) : local().recordNow(ask.address, ask.now.eta);
}

async function dateHere(ask: CatalogueAgeAsk, local: () => Sky): Promise<GalaxyAge> {
  if (profileMs() >= until) {
    await nextTurn();
    until = profileMs() + DATES_MS;
  }
  return stateAt({ sky: local(), address: ask.address, how: ask.how }, ask.moment);
}

export function readGalaxyAge(ask: CatalogueAgeAsk, local: () => Sky): Promise<GalaxyAge> {
  if (read) return read.age(ask);
  const answer = lastDate.then(() => dateHere(ask, local));
  lastDate = Promise.allSettled([answer]);
  return answer;
}
