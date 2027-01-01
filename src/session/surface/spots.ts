import { attemptAsync, failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { hasWorkers, work } from '../../engine/run/jobs/index';
import type { Plan } from '../../engine/run/jobs/queue';
import type { RockFaceRecord } from '../../makers/land/terrain/rock-look/records';
import type { Datum } from '../../makers/land/planet-sites/land/ground/datum-radius';
import type { Answer, PlaceAsked, Spot, Take, UniverseAsked } from '../../universe/address/faces';

interface SpotAsk { universe: UniverseAsked; address: string; ticks: string; spot: Spot }
export interface GroundHigh { readonly reliefM: number; readonly datum?: Datum }

const world = (asked: SpotAsk) => asked, alone = ({ address }: SpotAsk) => 'ground ' + address;
// source: an arrival on the twin, one spot of a shore took 3.4 s of the page, a third of it for the storms behind its swell
const plan = { id: 'surface/spot', jobs: {
  rock: { world, alone, estimateMs: 400, keep: 'rock-1' },
  high: { world, alone, estimateMs: 1500, keep: 'high-2' },
} } satisfies Plan;

async function rockHere(take: Take, asked: PlaceAsked, spot: Spot): Promise<Answer<RockFaceRecord>> {
  const { rockWallFromFaces } = await import('../../kinds/land/rock-wall/adapter'), wall = await rockWallFromFaces(take, asked, spot);
  return wall.ok ? succeeded(wall.value.record) : wall;
}

async function highHere(take: Take, asked: PlaceAsked, spot: Spot): Promise<Answer<GroundHigh>> {
  const body = await atPlace(take, 'ground', asked);
  if (!body.ok) return body;
  const { reliefAt, land } = body.value, datum = land?.datum;
  if (reliefAt) {
    const high = reliefAt(spot);
    return high.ok ? succeeded({ reliefM: high.value, ...datum && { datum } }) : high;
  }
  const ground = body.value.at(spot);
  return ground.ok ? succeeded({ reliefM: ground.value.reliefM, ...datum && { datum } }) : ground;
}

const made = { rock: rockHere, high: highHere };
type Kind = keyof typeof made;
type Read<K extends Kind> = ReturnType<(typeof made)[K]>;

export function spotJobs(takeFor: (universe: UniverseAsked, dated: boolean) => Take) {
  const run = <K extends Kind>(kind: K) => ({ universe, address, ticks, spot }: SpotAsk) => made[kind](takeFor(universe, true), { address, moment: BigInt(ticks) }, spot);
  return { ...plan, jobs: { rock: { ...plan.jobs.rock, run: run('rock') }, high: { ...plan.jobs.high, run: run('high') } } };
}

// source: OURS, the hands know no saved changes, so that a changed world is read where its changes are held
export async function spotRead<K extends Kind>(kind: K, take: Take, universe: UniverseAsked | undefined, asked: PlaceAsked, spot: Spot): Promise<Awaited<Read<K>>> {
  const changes = universe && hasWorkers() ? await atPlace(take, 'changes', asked) : undefined;
  if (!universe || !changes?.ok || changes.value.records.length || changes.value.tileDates?.length !== 0) return await made[kind](take, asked, spot) as Awaited<Read<K>>;
  const { address, moment } = asked, ask: SpotAsk = { universe, address, ticks: String(moment), spot };
  const read = await attemptAsync(() => work().request<Awaited<Read<K>>>(plan, kind, ask, 'screen'), why => ({ kind: 'not-loaded', face: 'ground', why: String(why) } as const));
  return read.ok ? read.value : failed(read.error) as Awaited<Read<K>>;
}
