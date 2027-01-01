import { questionKey } from '../../search/distance/notes';
import type { StarQuestion } from '../../search/distance/addressed';
import type { DrawQuestion } from '../../search/distance/service';
import type { StellarRoot } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import type { GalaxyDraw } from '../galaxy/draw';
import type { Plan } from '../../engine/run/jobs/queue';
import { keyOf } from '../../universe/rows';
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
export interface AgesAsk extends Omit<AgeAsk, 'ticks'> { ticks: readonly string[] }
export interface StartAsk extends CatalogueAsk { wish: Wish; centre: Place }
export interface PopulationAsk extends CatalogueAsk { now: Now }
export type PickAnswerFault = PickFault | RecordFault | CellFault;
export type PickAnswer = Result<Address, PickAnswerFault>;
export type GalaxyAnswer = ReturnType<typeof galaxyIn>;

export interface RootAsk { question: StarQuestion; draw: GalaxyDraw }
export interface PointAsk { question: StarQuestion; draw?: GalaxyDraw; root?: StellarRoot; record?: GalaxyDraw['record'] }
export interface TreeAsk { question: DrawQuestion; draw?: GalaxyDraw }
const pointKey = ({ question }: PointAsk) => questionKey(question);
const rootKey = ({ question, draw }: RootAsk) => questionKey({ ...question, address: keyOf(draw.record.address) });

export const catalogueJobs = { id: 'catalogue addresses', jobs: {
  // source: cold seed 21 catalogue search and frame worker profile
  pick: { estimateMs: 25_000, sliceMs: () => 4 },
  // source: the arrival at bone-shore in the twin (31 December 2026), ms behind each: the galaxy 6000, its root 8500, the star 600, the world's globe 2700
  // source: OURS, no world is known before its galaxy and its star, so the first ground of it waits for these two
  record: { first: true, estimateMs: 40, opens: 18_000, remember: true },
  age: { estimateMs: 40, remember: true },
  // source: 680 historical dates of seed 1 took 485 ms in the frame worker test.
  // source: OURS, the light of a galaxy waits for its dates, and after it nothing but the drawing; slices as of a pick, so that the first relief gets in between
  ages: { estimateMs: 485, opens: 0, sliceMs: () => 4 },
  // source: seed 1 CPU profiles, root totals 4–8 s, cell paths 0.1–0.6 s, galaxy and bright catalogue several seconds.
  stellarRoot: { estimateMs: 6000, sliceMs: () => 100, opens: 3500, key: rootKey, shared: 'draw', remember: true, keep: 'stellar-root-2' },
  star: { first: true, estimateMs: 400, opens: 2900, key: pointKey, shared: 'draw', remember: true },
  stellarDraw: { estimateMs: 6000, sliceMs: () => 100, key: ({ question }: TreeAsk) => JSON.stringify(question), shared: 'draw', remember: true },
  savedHosts: { estimateMs: 40 },
  population: { estimateMs: 40, remember: true },
} } satisfies Plan;
