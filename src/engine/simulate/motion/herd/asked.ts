import type { Shape } from '../../../../makers/life/creatures/skin/lines';
import type { MotionFrame } from '../../../../makers/shared/motion/gives';
import type { BodyRecord, EnvironmentSpec } from '../../../../makers/shared/motion/record';
import type { TrackWay } from '../../../../makers/shared/motion/track';
import type { WindField } from '../../../../makers/shared/motion/wind';
import type { Plan } from '../../../run/jobs/queue';
import type { Spot, UniverseAsked } from '../../../../universe/address/faces';
import { SECOND } from '../../../../universe/time/clock';

export const HERD_BLOCK = 32n * SECOND;

export interface HerdAsked {
  readonly universe: UniverseAsked;
  readonly tile: string;
  readonly block: string;
  readonly spot: Spot;
  readonly radiusM: number;
  readonly most: number;
}
export interface Underfoot { readonly cellM: number; readonly nodes: readonly number[]; readonly heightsM: readonly number[] }
export interface HerdMember {
  readonly address: string;
  readonly individual: number;
  readonly doing: string;
  readonly why: string;
  readonly shape: Shape;
  readonly size: number;
  readonly body: BodyRecord;
  readonly restM: Float64Array;
  readonly way: TrackWay;
  readonly environment: EnvironmentSpec;
  readonly wind: WindField;
  readonly frame: MotionFrame;
  readonly heightM: number;
}
export interface Herd { readonly members: readonly HerdMember[]; readonly notInYet: readonly string[] }

interface Stretch { readonly from: string; readonly errorM: number }
export type FeetAsked = Pick<HerdMember, 'address' | 'body' | 'way' | 'frame'> & Pick<HerdAsked, 'universe' | 'tile'> & Stretch;
export type StepsAsked = Pick<HerdMember, 'address' | 'body' | 'way' | 'environment' | 'wind'> & Pick<HerdAsked, 'universe'> & Stretch & { readonly underfoot: Underfoot };

const stretchKey = ({ universe, address, from, errorM }: Stretch & Pick<HerdMember, 'address'> & Pick<HerdAsked, 'universe'>) => [JSON.stringify(universe), address, from, errorM].join(' ');
// source: ESTIMATE, one hand keeps what it has read of a world for all its herds
const worldHand = ({ tile }: Pick<HerdAsked, 'tile'>) => 'herds of ' + tile.split('>ground')[0];

// source: ESTIMATE, a tile of herds planned from the start on one hand
export const herdPlan = { id: 'body-motion', jobs: {
  // source: MEASURED 1 January 2027, a hand that was told nothing made the star, the crust, the climate and the globe of the world again for its first herd
  herd: { world: ({ universe, tile, block }: HerdAsked) => ({ universe, address: tile, ticks: String(BigInt(block) * HERD_BLOCK) }), estimateMs: 2000, alone: worldHand },
  feet: { world: ({ universe, tile, way }: FeetAsked) => ({ universe, address: tile, ticks: String(way.originMoment) }), estimateMs: 40, key: stretchKey, alone: worldHand },
  steps: { estimateMs: 200, key: stretchKey },
} } satisfies Plan;
