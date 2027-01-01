import { BoundedMap } from '../../../core/memory/cache';
import { attemptAsync, failed, succeeded } from '../../../core/result';
import { floorDiv } from '../../../makers/shared/sound/time';
import type { Answer, Take, UniverseAsked } from '../../../universe/address/faces';
import { SECOND, type Moment } from '../../../universe/time/clock';
import type { Jobs, JobSource, Plan } from '../../run/jobs/queue';
import { cartesianCell, cellMiddleM, type CartesianCell } from '../../../core/math/geometry/voxel';
import { levelAt, ROOM_CELL_M, type Around, type Walker } from './here';
import { openAround } from './open';
import { Listener, type Soundscape } from './scene';
import type { StudioRequest } from '../studio.dev';

export interface SoundRequest {
  readonly universe: UniverseAsked;
  readonly address: string;
  readonly hour: string;
  readonly cell: CartesianCell;
  readonly speedMps: number;
}

const HOUR = 3600n * SECOND;
// source: same 4 m room cell as Listener, sampled at its centre for order-independent prefetch.
export function soundRequest(universe: UniverseAsked, address: string, at: Moment, walker: Walker): SoundRequest {
  return { universe, address, hour: String(floorDiv(at, HOUR)), cell: cartesianCell(walker.atM, ROOM_CELL_M),
    speedMps: Math.round(walker.speedMps * 10) / 10 };
}

const world = ({ universe, address, hour }: SoundRequest) => ({ universe, address, ticks: String(BigInt(hour) * HOUR) });

// source: seeded rain-route timings recorded in d00a18b03~1, in milliseconds.
export const soundPlan = { id: 'world-sound', jobs: {
  sum: { world, estimateMs: 250, keep: 'sum-1', remember: true, alone: () => 'sound sum' },
  studio: { world: ({ universe, address, moment }: StudioRequest) => address ? { universe, address, ticks: moment } : undefined, estimateMs: 36000, keep: 'studio-1', alone: () => 'sound studio' },
  near: { world, estimateMs: 36000, keep: 'near-1', remember: true, alone: () => 'sound detail' },
} } satisfies Plan;
export type Detail = 'sum' | 'near';

export function soundJobs(takeFor: (universe: UniverseAsked) => Take): JobSource[] {
  const places = new BoundedMap<string, Around>(4);
  const run = (coarse: boolean) => async ({ universe, address, hour, cell, speedMps }: SoundRequest): Promise<Answer<Soundscape>> => {
    const atM = cellMiddleM(cell, ROOM_CELL_M), { north, up } = levelAt(atM);
    const walker = { atM, forward: north, up, speedMps };
    const key = JSON.stringify([universe, address, hour]);
    const held = coarse ? places.get(key) : undefined;
    const here = held ? succeeded({ ...held, walker })
      : await openAround(takeFor(universe), universe.seed, { address, moment: BigInt(hour) * HOUR }, walker, coarse);
    if (!here.ok) return here;
    const local = here.value;
    if (coarse && local.waters.ok && local.weather.ok && local.atmosphere?.ok) places.set(key, local);
    return succeeded(new Listener(0).hear(local));
  };
  return [{ ...soundPlan, jobs: {
    sum: { ...soundPlan.jobs.sum, run: run(true) },
    near: { ...soundPlan.jobs.near, run: run(false) },
    studio: { ...soundPlan.jobs.studio, run: async (data: StudioRequest) => {
      const { studio } = await import('../studio.dev');
      return studio(data, takeFor(data.universe));
    } },
  } }];
}

export async function requestSound(jobs: Pick<Jobs, 'request'>, query: SoundRequest, detail: Detail, ahead = false, signal?: AbortSignal): Promise<Answer<Soundscape>> {
  const reply = await attemptAsync(() => jobs.request<Answer<Soundscape>>(soundPlan, detail, query, ahead ? 'going' : 'standing', signal),
    why => ({ kind: 'not-loaded', face: 'sound', why: String(why) } as const));
  return reply.ok ? reply.value : failed(reply.error);
}
