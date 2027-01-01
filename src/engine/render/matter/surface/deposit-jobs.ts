import { BoundedMap } from '../../../../core/memory/cache';
import { attemptAsync, failed } from '../../../../core/result';
import type { Answer, PlaceAsked, Take, UniverseAsked } from '../../../../universe/address/faces';
import { WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import { work } from '../../../run/jobs';
import type { Plan } from '../../../run/jobs/queue';
import type { GroundSamples } from '../gives';
import { depositSteps, type DepositReader } from './deposits';

interface Query {
  universe: UniverseAsked; address: string; ticks: string;
  tile: GroundSamples['tile']; radiusM: number; stored: Float32Array;
}

const plan = { id: 'surface', jobs: {
  // source: the same dated minerals, waters and climate as the ground district.
  deposits: { world: (asked: Query) => asked, estimateMs: 1000, sliceMs: () => 100, keep: 'surface-deposits-1', alone: ({ address }: Query) => 'ground ' + address },
} } satisfies Plan;

export function depositJobs(takeFor: (universe: UniverseAsked, dated: boolean) => Take) {
  async function open({ universe, address, ticks }: Query) {
    const face = await takeFor(universe, true)('substances');
    if (!face.ok) return face;
    const moment = BigInt(ticks);
    const base = await face.value.of({ address: WHOLE_UNIVERSE, moment });
    if (!base.ok) return base;
    return base.value.atDeposits?.({ address, moment }) ?? failed({ kind: 'part-not-in-yet', what: 'dated deposits' } as const);
  }
  const sources = new BoundedMap<string, ReturnType<typeof open>>(4);
  async function* steps(query: Query): AsyncGenerator<void, Answer<Float32Array>> {
    const { universe, address, ticks, tile, radiusM, stored } = query;
    const key = JSON.stringify([universe, address, ticks]);
    const catalogue = await sources.getOrMake(key, () => open(query));
    if (!catalogue.ok) { sources.delete(key); return catalogue; }
    if (!catalogue.value.deposits) return failed({ kind: 'part-not-in-yet', what: 'surface deposits' });
    yield;
    return yield* depositSteps(catalogue.value.deposits, tile, radiusM, stored);
  }
  async function run(query: Query) {
    const work = steps(query);
    for (;;) { const step = await work.next(); if (step.done) return step.value; }
  }
  return [{ ...plan, jobs: { deposits: { ...plan.jobs.deposits, run, steps } } }];
}

export function depositReader(universe: UniverseAsked, { address, moment }: PlaceAsked): DepositReader {
  return { async request(tile, radiusM, stored) {
    const query: Query = { universe, address, ticks: String(moment), tile, radiusM, stored };
    const read = await attemptAsync(() => work().request<Answer<Float32Array>>(plan, 'deposits', query, 'screen'),
      why => ({ kind: 'not-loaded', face: 'substances', why: String(why) } as const));
    return read.ok ? read.value : read;
  } };
}
