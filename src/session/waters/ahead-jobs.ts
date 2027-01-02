import { attemptAsync, failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { GROUND_SIDE } from '../../engine/render/debug-picture/surface/sphere';
import { cellMiddle } from '../../engine/run/things/place';
import { hasWorkers, work } from '../../engine/run/jobs/index';
import type { Plan } from '../../engine/run/jobs/queue';
import { waterOn } from '../../core/physics/matter/weather/wet';
import type { Waters } from '../../makers/land/waters/gives';
import type { StormSwellTrack } from '../../makers/land/waters/sea/storm-swell';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../universe/address/faces';
import { swellTracks } from './storms';

interface SwellAsk { universe: UniverseAsked; address: string; ticks: string }
// source: an arrival on the twin at a shore of seed 1, the ways of its storms took 2.9 s of the worker that makes every picture
const plan = { id: 'waters/ahead', jobs: {
  tracks: { world: (asked: SwellAsk) => asked, estimateMs: 2900, keep: 'tracks-1', remember: true },
  // source: the same arrival, 256 places of each page of ground asked for their water, 1.3 s in one picture
  wet: { world: ({ sea }: WetAsk) => sea, estimateMs: 60, keep: 'wet-1', remember: true },
} } satisfies Plan;

export interface WetAsk { sea: SwellAsk; face: number; i: number; j: number; level: number; radiusM: number }

export function wetPlaces(waters: Pick<Waters, 'at' | 'dryAt'>, { face, i, j, level, radiusM }: Omit<WetAsk, 'sea'>): Answer<readonly number[]> {
  const wet: number[] = [];
  for (let x = 0; x < GROUND_SIDE; x++) for (let y = 0; y < GROUND_SIDE; y++) {
    const { dir, reachM } = cellMiddle({ frame: '', level, at: [face, i * GROUND_SIDE + x, j * GROUND_SIDE + y] }, radiusM);
    const water = waterOn(waters, { direction: [...dir], cellM: reachM });
    if (!water.ok) return water;
    const kind = water.value?.bodyKind;
    if (kind === 'sea' || kind === 'pool') wet.push(y * (GROUND_SIDE + 1) + x);
  }
  return succeeded(wet);
}

async function wetHere(take: Take, { sea: { address, ticks }, ...page }: WetAsk): Promise<Answer<readonly number[]>> {
  const waters = await atPlace(take, 'waters', { address, moment: BigInt(ticks) });
  return waters.ok ? wetPlaces(waters.value, page) : waters;
}

async function tracksHere(take: Take, asked: PlaceAsked): Promise<Answer<readonly StormSwellTrack[]>> {
  const weather = await atPlace(take, 'weather', asked);
  return weather.ok ? swellTracks(weather.value, asked.moment) : weather;
}

export const waterJobs = (takeFor: (universe: UniverseAsked) => Take) => ({ ...plan, jobs: {
  wet: { ...plan.jobs.wet, run: (ask: WetAsk) => wetHere(takeFor(ask.sea.universe), ask) },
  tracks: { ...plan.jobs.tracks,
  run: ({ universe, address, ticks }: SwellAsk) => tracksHere(takeFor(universe), { address, moment: BigInt(ticks) }),
} } });

export async function tracksSoon(universe: UniverseAsked, { address, moment }: PlaceAsked): Promise<Answer<readonly StormSwellTrack[]> | undefined> {
  if (!hasWorkers()) return;
  const read = await attemptAsync(() => work().request<Answer<readonly StormSwellTrack[]>>(plan, 'tracks', { universe, address, ticks: String(moment) }, 'sheet'),
    why => ({ kind: 'not-loaded', face: 'weather', why: String(why) } as const));
  return read.ok ? read.value : failed(read.error);
}

export async function wetSoon(ask: WetAsk): Promise<Answer<readonly number[]>> {
  const read = await attemptAsync(() => work().request<Answer<readonly number[]>>(plan, 'wet', ask, 'sheet'), why => ({ kind: 'not-loaded', face: 'waters', why: String(why) } as const));
  return read.ok ? read.value : failed(read.error);
}
