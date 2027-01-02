import type { Plan } from '../../run/jobs/queue';
import type { PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import type { CornerWaves } from './record';
import type { Bed, WaterTile } from './tile';

export interface WaterAsk {
  readonly universe: UniverseAsked;
  readonly address: PlaceAsked['address'];
  readonly ticks: string;
  readonly lit: boolean;
  readonly page: Bed;
}
export interface MadeWater { readonly tile: WaterTile; readonly corners: CornerWaves[] }

export const waterPlan = { id: 'waters', jobs: {
  // source: ESTIMATE, 25 corners of a tile once the waters of the world are open
  // source: OURS, the date is in the question, so a tile is seldom asked for twice and has the small share of the shelf
  tile: { world: (ask: WaterAsk) => ask, estimateMs: 40, keep: 'water-tile-2', ofView: true, remember: true, key: (ask: WaterAsk) => JSON.stringify(ask) },
  // source: OURS, a tile of the seas that stand by the form of their world alone; its hand waits for no climate and no map of that world, and nobody asks for it once the true waters are there
  // source: MEASURED in Node on a loaded M3, 7 to 17 ms in the middle of 60 tiles at levels 0 to 12, without waves; so short that none is kept on the disk
  'first-tile': { first: true, estimateMs: 12, key: (ask: WaterAsk) => JSON.stringify(ask) },
  // source: measured in Node on an M3, some 2 s for the one pattern that all foam is cut from
  lace: { estimateMs: 2000, keep: 'lace-1', remember: true, key: () => 'foam' },
  // source: MEASURED in Node on a loaded M3, 194 ms of processor time for the grain of white water and 391 for the net of foam
  surf: { estimateMs: 600, keep: 'surf-1', remember: true, key: () => 'surf' },
} } satisfies Plan;
