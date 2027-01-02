import { questionKey } from '../../search/distance/notes';
import type { StarQuestion } from '../../search/distance/addressed';
import type { DrawQuestion } from '../../search/distance/service';
import type { StellarRoot } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import type { StarsNearAsk } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { GalaxyDraw } from '../galaxy/draw';
import type { Regions } from '../../makers/cosmos/galaxy/laws/nebulae';
import type { Plan } from '../../engine/run/jobs/queue';
import { keyOf } from '../../universe/rows';
import type { Result } from '../../core/result';
import type { CellFault } from '../../universe/rows';
import { NONE, type Common } from '../../universe/common';
import { catalogueKey } from '../../universe/catalogue/key';
import type { Address, PickFault, Place, RecordFault, Wish } from '../../universe/interface';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import type { HostTile } from '../../universe/catalogue/hosts';
import type { Now } from '../../universe/time/now';
import type { SystemPast } from '../../universe/ages/system';
import type { PastNote } from '../../universe/ages/told';
import type { HostsNote } from '../../universe/catalogue/told';
import { specKey, type Spec } from '../../universe/systems/record';
import type { galaxyIn } from '../galaxy/frame';

export interface CatalogueAsk { seed: number; causes?: CatalogueCauses; how?: Common }
export interface GalaxyAsk extends CatalogueAsk { address: Address; now: Pick<Now, 'eta'>; observer?: Place }
export interface AgeAsk extends CatalogueAsk { address: Address; how: Common; ticks: string }
export interface AgesAsk extends Omit<AgeAsk, 'ticks'> { ticks: readonly string[] }
export interface StartAsk extends CatalogueAsk { wish: Wish; centre: Place }
export interface PopulationAsk extends CatalogueAsk { now: Now }
export type PickAnswerFault = PickFault | RecordFault | CellFault;
export type PickAnswer = Result<Address, PickAnswerFault>;
type FoundGalaxy = ReturnType<typeof galaxyIn>;
export type GalaxyAnswer = Exclude<FoundGalaxy, { ok: true }> | { readonly ok: true; readonly value: Extract<FoundGalaxy, { ok: true }>['value'] & { readonly hosts?: HostTile } };
export const HOSTS_TOPIC = 'galaxy hosts';

export interface PastAsk { spec: Spec }
export const PAST_TOPIC = 'past of a system';
export const pastNote = ({ spec }: PastAsk, past: SystemPast) => ({ topic: PAST_TOPIC, name: specKey(spec), value: { spec, past } satisfies PastNote });

export interface RootAsk { question: StarQuestion; draw?: GalaxyDraw; young?: readonly (Regions | null)[] }
export interface PointAsk { question: StarQuestion; draw?: GalaxyDraw; root?: StellarRoot; record?: GalaxyDraw['record'] }
export interface CellAsk { question: StarQuestion; record: GalaxyDraw['record'] }
export interface NearAsk { question: StarQuestion; ask: StarsNearAsk; draw: GalaxyDraw; young: readonly (Regions | null)[] }
export interface TreeAsk { question: DrawQuestion; draw?: GalaxyDraw }
const recordKey = ({ seed, causes, how = NONE, address, now, observer }: GalaxyAsk) =>
  JSON.stringify([catalogueKey(seed, causes), how, keyOf(address), now.eta, observer && [observer.cell, observer.offset]]);
const pointKey = ({ question }: PointAsk) => questionKey(question);
const rootKey = ({ question }: RootAsk) => questionKey(question);

// source: the arrival at bone-shore in the twin (1 January 2027), each of four hands made the same web fields again for the hosts of one galaxy, 1.1 to 1.6 s each
const hostsToTell = ({ seed, causes }: GalaxyAsk, made: object) => {
  const found = made as GalaxyAnswer, tile = found.ok ? found.value.hosts : undefined;
  return tile && { topic: HOSTS_TOPIC, name: [catalogueKey(seed, causes), tile.level, ...tile.cell].join('/'), value: { seed, causes, tile } satisfies HostsNote };
};
const nearKey = ({ question, ask }: NearAsk) => JSON.stringify([questionKey(question), ask]);

export const catalogueJobs = { id: 'catalogue addresses', jobs: {
  // source: cold seed 21 catalogue search and frame worker profile
  pick: { estimateMs: 25_000, sliceMs: () => 4 },
  // source: the arrival at bone-shore in the twin (31 December 2026), ms behind each: the galaxy 6000, its root 8500, the star 600, the world's globe 2700
  // source: OURS, no world is known before its galaxy; its star is pressed by whoever goes there, and many stars that are only seen may not take every hand
  // source: MEASURED on four cold jumps to the meadow on the twin (1 January 2027, load 55 to 110), .48 to .52 s the record of a galaxy and .48 to 1.33 s its age
  record: { first: true, estimateMs: 500, opens: 18_000, key: recordKey, keep: 'galaxy-record-2', remember: true, tells: hostsToTell },
  age: { estimateMs: 500, remember: true },
  // source: 680 historical dates of seed 1 took 485 ms in the frame worker test.
  // source: OURS, the light of a galaxy waits for its dates, and after it nothing but the drawing; slices as of a pick, so that the first relief gets in between
  ages: { estimateMs: 485, opens: 0, sliceMs: () => 4 },
  // source: seed 1 CPU profiles, root totals 4–8 s, cell paths 0.1–0.6 s, galaxy and bright catalogue several seconds.
  stellarRoot: { estimateMs: 6000, inPieces: true, sliceMs: () => 100, opens: 3500, key: rootKey, shared: 'draw', remember: true, keep: 'stellar-root-3' },
  star: { estimateMs: 400, opens: 2900, keep: 'star-1', key: pointKey, shared: 'draw', remember: true },
  // source: five galaxies in Node, 180 to 510 ms for the shape of each and a few for the cell
  cellStar: { estimateMs: 400, opens: 2900, keep: 'cell-star-1', key: pointKey, remember: true },
  // source: ESTIMATE, the same way as to the root, and the clusters of the galaxy besides
  starsNear: { estimateMs: 8000, sliceMs: () => 100, key: nearKey, shared: 'draw', remember: true, keep: 'stars-near-1' },
  stellarDraw: { estimateMs: 6000, sliceMs: () => 100, key: ({ question }: TreeAsk) => JSON.stringify(question), shared: 'draw', remember: true },
  // source: MEASURED, seed 1 on GitHub's Linux (2 January 2027, 25e8d5a73), 34 and 51 ms each, and three threads made it for one world
  past: { estimateMs: 40, key: ({ spec }: PastAsk) => specKey(spec), tells: (ask: PastAsk, made: object) => pastNote(ask, made as SystemPast) },
  savedHosts: { estimateMs: 40 },
  population: { estimateMs: 40, remember: true },
} } satisfies Plan;
