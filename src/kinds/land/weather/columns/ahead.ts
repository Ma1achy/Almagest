import type { Bands } from '../../../../core/physics/light/emission/bands';
import { bandsKey } from '../../../../engine/render/picture/bands';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { jobKey, type Jobs } from '../../../../engine/run/jobs/queue';
import type { UniverseAsked } from '../../../../universe/address/faces';
import { written, type Moment } from '../../../../universe/time/clock';
import { cloudJobs, type BrickRequest, type MadeBrick } from './jobs';
import type { Fill } from './fill';

interface Entry {
  stood: string;
  address: string;
  used: boolean;
  stop: AbortController;
  made?: MadeBrick;
}

const keys = new WeakMap<Bands, string>();
function keyOfBands(bands: Bands): string {
  let key = keys.get(bands);
  if (!key) keys.set(bands, key = bandsKey(bands));
  return key;
}

export function bricksAhead(universe: UniverseAsked, jobs: Pick<Jobs, 'request'>, wake: () => void) {
  const entries = new Map<string, Entry>(), last = new Map<string, MadeBrick>();
  let revision = 0;
  async function send(entry: Entry, request: BrickRequest, errorPx: number) {
    const answer = await attemptAsync(() => jobs.request<MadeBrick>(cloudJobs, 'brick', request, 'screen',
      entry.stop.signal, () => errorPx), why => ({ kind: 'not-loaded', face: 'clouds', why: String(why) } as const));
    if (entry.stop.signal.aborted) return;
    entry.made = answer.ok ? answer.value : { result: answer, fillMs: 0 };
    if (entry.made.result.ok) last.set(entry.stood, entry.made);
    wake();
  }
  return {
    begin() {
      const wanted = new Set([...entries.values()].flatMap(({ used, stood }) => used ? [stood] : []));
      for (const stood of last.keys()) if (!wanted.has(stood)) last.delete(stood);
      for (const [key, entry] of entries) {
        if (!entry.used) {
          entry.stop.abort();
          entries.delete(key);
        }
        entry.used = false;
      }
    },
    moved() {
      revision++;
      for (const entry of entries.values()) entry.stop.abort();
      entries.clear();
      last.clear();
    },
    get late() { return [...entries.values()].filter(e => e.used && !e.made).map(e => e.address); },
    get held() { return entries; },
    need(address: string, body: string, moment: Moment, box: Fill, errorPx: number, place = address) {
      const request = { seed: universe.seed, how: universe.how, ticks: written(moment), address: body, revision, box };
      const { bands, ...shape } = box, lit = bands ? keyOfBands(bands) : '', key = jobKey(cloudJobs, 'brick', { ...request, box: shape }) + lit, stood = place + lit;
      const previous = entries.get(key);
      if (previous) {
        previous.used = true;
        return previous.made ?? last.get(stood);
      }
      const entry = { address, stood, used: true, stop: new AbortController() };
      entries.set(key, entry);
      heard(send(entry, request, errorPx), 'Cloud brick at ' + address);
      return last.get(stood);
    },
  };
}
