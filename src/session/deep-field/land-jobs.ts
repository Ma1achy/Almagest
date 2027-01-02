import { attemptAsync, failed, succeeded } from '../../core/result';
import { BoundedMap } from '../../core/memory/cache';
import { heard, noteFailure } from '../../core/workers/spawn';
import { existingWork, hasWorkers, work } from '../../engine/run/jobs/index';
import type { Jobs, JobSource, Plan } from '../../engine/run/jobs/queue';
import { withPlaces } from '../../kinds/land/planet/land/page/with-places';
import { charterWithClimate } from '../../kinds/land/planet/requests';
import type { GroundMean, WorldLand } from '../../makers/land/planet-sites/living/gives';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { Air, Charter } from '../../makers/land/planet-sites/living/globe';
import type { Answer, Face, PlaceAsked, Take, UniverseAsked } from '../../universe/address/faces';
import { read, written } from '../../universe/time/clock';
import type { TakeFor } from '../plug/contract';
import { landDate, worldLandAt } from './dated-surface';

interface LandRequest extends UniverseAsked { readonly address: string; readonly ticks: string }
export const LAND_TOPIC = 'world land';
export interface LandNote { readonly of: string; readonly land: WorldLand }
const landKey = ({ seed, how, address, ticks }: LandRequest) => JSON.stringify([seed, how, address, ticks]);
// source: near.ts, four worlds a hand
const told = new BoundedMap<string, WorldLand>(4);
export const takeLand = ({ of, land: given }: LandNote): void => { told.set(of, given); };
interface MeanRequest { readonly land: Land; readonly radiusM: number; readonly map?: Charter & { readonly air: Air } }
interface MadeMean { readonly result: Answer<GroundMean> }
interface MadeLand { readonly result: Answer<WorldLand> }

// source: seed 1 star 11/0/0/0/39 in Node on a shared Mac, 926 ms for its fifteen bodies with their star
// source: the same star told, .12 to .29 s of every hand that reads its world went into the past of it again
const land = { estimateMs: 60, keep: 'world-land-1', remember: true, tells: (asked: LandRequest, made: object) => {
  const { result } = made as MadeLand;
  if (!result.ok) return;
  return { topic: LAND_TOPIC, name: landKey(asked), value: { of: landKey(asked), land: result.value } satisfies LandNote };
} } as const;
// source: seed 1 star 11/0/0/0/39 in Node on a shared Mac, 40 to 220 ms of processor time a world
const mean = { estimateMs: 130, keep: 'ground-mean-2', remember: true, key: ({ land: of, radiusM }: MeanRequest) => JSON.stringify([of, radiusM]) } as const;
const plan = { id: 'deep-field', jobs: { land, mean } } satisfies Plan;

export const landJobs = (takeFor: TakeFor): JobSource => ({ id: plan.id, jobs: { land: { ...land,
  async run({ address, ticks, seed, how }: LandRequest): Promise<MadeLand> {
    const moment = read(ticks);
    return { result: moment.ok ? await worldLandAt(takeFor({ seed, how }), { address, moment: moment.value }) : failed({ kind: 'outside-law', law: 'land clock', says: moment.error.message }) };
  },
}, mean: withPlaces<MeanRequest, object>({ ...mean, async run({ land: of, radiusM, map }: MeanRequest): Promise<MadeMean> { return { result: (await import('./ground-mean')).meanOf(of, radiusM, map) }; },
  async *steps({ land: of, radiusM, map }: MeanRequest) { return { result: yield* (await import('./ground-mean')).meanSteps(of, radiusM, map) }; } }) } });

const landAt = ({ seed, how }: UniverseAsked, { address, moment }: PlaceAsked): LandRequest => ({ seed, how, address, ticks: written(landDate(moment)) });

export function landFrom(take: Take, universe: UniverseAsked): Face<WorldLand> {
  return { of: async (asked): Promise<Answer<WorldLand>> => {
    const jobs = hasWorkers() ? existingWork() ?? work() : undefined;
    if (!jobs) { const given = told.get(landKey(landAt(universe, asked))); return given ? succeeded(given) : worldLandAt(take, asked); }
    const made = await attemptAsync(() => jobs.request<MadeLand>(plan, 'land', landAt(universe, asked), 'screen'), why => ({ kind: 'not-loaded', face: 'world-land', why: String(why) } as const));
    return made.ok ? made.value.result : made;
  } };
}

// source: ESTIMATE, the worlds of some tens of systems
const MEANS_KEPT = 1024;

export function meanFrom(universe: UniverseAsked): Face<GroundMean> {
  const means = new BoundedMap<string, Answer<GroundMean>>(MEANS_KEPT), hearers = new Set<(addresses: readonly string[]) => void>();
  const made = async (jobs: Jobs, asked: PlaceAsked): Promise<Answer<GroundMean>> => {
    const given = (await jobs.request<MadeLand>(plan, 'land', landAt(universe, asked), 'nearby')).result;
    if (!given.ok) return given;
    const { recipe } = given.value;
    if (!recipe) return failed({ kind: 'nothing-there', address: asked.address, what: 'ground' });
    const { land, radiusM } = recipe, at = { land, radiusM }, { planet } = land;
    if (!planet || planet.giant) return (await jobs.request<MadeMean>(plan, 'mean', at, 'nearby')).result;
    const { groundMap: omittedMap, drainage: omittedDrainage, ...map } = await charterWithClimate(jobs, planet, radiusM, 'nearby');
    return (await jobs.request<MadeMean>(plan, 'mean', { ...at, map }, 'nearby')).result;
  };
  return {
    of(asked) {
      const at = { address: asked.address, moment: landDate(asked.moment) }, key = at.address + '|' + written(at.moment), had = means.peek(key);
      if (had) return Promise.resolve(had);
      const coming: Answer<GroundMean> = failed({ kind: 'part-not-in-yet', what: 'the mean of the ground of ' + at.address }), jobs = hasWorkers() ? existingWork() ?? work() : undefined;
      if (!jobs) return Promise.resolve(coming);
      means.set(key, coming);
      heard(attemptAsync(() => made(jobs, at), why => ({ kind: 'not-loaded', face: 'ground-mean', why: String(why) } as const)).then(told => {
        if (!told.ok) { means.delete(key); noteFailure('The mean of a ground was not made', told.error); return; }
        means.set(key, told.value);
        for (const hear of hearers) hear([at.address]);
      }), 'The mean of a ground');
      return Promise.resolve(coming);
    },
    moved(hear) { hearers.add(hear); return () => { hearers.delete(hear); }; },
  };
}
