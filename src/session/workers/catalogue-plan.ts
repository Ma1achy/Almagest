import type { Plan } from '../../engine/run/jobs/queue';
import type { Result } from '../../core/result';
import type { CellFault } from '../../universe/rows';
import type { Common } from '../../universe/common';
import type { Address, PickFault, Place, RecordFault, Wish } from '../../universe/interface';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import type { Now } from '../../universe/time/now';
import type { galaxyIn } from '../galaxy/frame';

export interface CatalogueAsk { seed: number; causes?: CatalogueCauses; how?: Common }
export interface GalaxyAsk extends CatalogueAsk { address: Address; now: Pick<Now, 'eta'>; observer?: Place }
export interface AgeAsk extends CatalogueAsk { address: Address; how: Common; ticks: string }
export interface StartAsk extends CatalogueAsk { wish: Wish; centre: Place }
export interface PopulationAsk extends CatalogueAsk { now: Now }
export type PickAnswerFault = PickFault | RecordFault | CellFault;
export type PickAnswer = Result<Address, PickAnswerFault>;
export type GalaxyAnswer = ReturnType<typeof galaxyIn>;

export const catalogueJobs = { id: 'catalogue addresses', jobs: {
  // source: .job/profile-third-before, cold seed 21 catalogue search and frame worker profile
  pick: { estimateMs: 25_000, sliceMs: () => 4 },
  record: { estimateMs: 40, remember: true },
  age: { estimateMs: 40 },
  savedHosts: { estimateMs: 40 },
  population: { estimateMs: 40, remember: true },
} } satisfies Plan;
