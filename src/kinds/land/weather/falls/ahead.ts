import { attemptAsync } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { heard } from '../../../../core/workers/spawn';
import { fallCell, type FallPlace, type Falls } from '../../../../engine/render/particles/nearby';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import type { Answer, AnswerFault, UniverseAsked } from '../../../../universe/address/faces';
import { SECOND, written, type Moment } from '../../../../universe/time/clock';
import { fallJobs } from './jobs';

// source: OURS, a shower keeps its strength for a minute; its drops move with the clock of every picture
const LASTS = 60n * SECOND;
interface Held { used: boolean; stands?: Answer<Falls>; key?: string; stop?: AbortController }

export function fallsAhead(universe: UniverseAsked, jobs: Pick<Jobs, 'request'>, wake: () => void) {
  const held = new Map<string, Held>();
  let revision = 0;
  async function send(fall: Held, request: object, stop: AbortController) {
    const answer = await attemptAsync(() => jobs.request<Answer<Falls>>(fallJobs, 'fall', request, 'sheet', stop.signal),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'particles', why: String(why) }));
    if (stop.signal.aborted) return;
    fall.stands = answer.ok ? answer.value : answer;
    fall.stop = undefined;
    wake();
  }
  return {
    begin() {
      for (const [address, fall] of held) {
        if (!fall.used) { fall.stop?.abort(); held.delete(address); }
        fall.used = false;
      }
    },
    moved() {
      revision++;
      for (const fall of held.values()) fall.stop?.abort();
      held.clear();
    },
    get late() { return [...held].filter(([, { used, stop }]) => used && stop).map(([address]) => address + ' rain and spray'); },
    get held() { return held; },
    need(address: string, moment: Moment, place: FallPlace, bands: Bands): Answer<Falls> | undefined {
      const request = { seed: universe.seed, how: universe.how, address, ticks: written(moment - moment % LASTS), revision, place: fallCell(place), bands };
      const key = JSON.stringify(request), fall: Held = held.get(address) ?? { used: true };
      held.set(address, fall);
      fall.used = true;
      if (fall.key !== key) {
        fall.stop?.abort();
        fall.key = key;
        fall.stop = new AbortController();
        heard(send(fall, request, fall.stop), 'Rain and spray at ' + address);
      }
      return fall.stands;
    },
  };
}
