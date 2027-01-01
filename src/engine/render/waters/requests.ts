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
  tile: { estimateMs: 40, remember: true, shared: 'waters', key: (ask: WaterAsk) => JSON.stringify(ask) },
  // source: measured in Node on an M3, some 2 s for the one pattern that all foam is cut from
  lace: { estimateMs: 2000, remember: true, shared: 'waters', key: () => 'foam' },
  // source: MEASURED in Node on a loaded M3, 194 ms of processor time for the grain of white water and 391 for the net of foam
  surf: { estimateMs: 600, keep: 'surf-1', remember: true, shared: 'waters', key: () => 'surf' },
} } satisfies Plan;
