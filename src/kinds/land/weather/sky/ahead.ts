import { attemptAsync, type Result } from '../../../../core/result';
import { rest } from '../../../../core/memory/rested';
import { heard, noteFailure } from '../../../../core/workers/spawn';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';
import { jobKey, type Jobs } from '../../../../engine/run/jobs/queue';
import type { AnswerFault, UniverseAsked } from '../../../../universe/address/faces';
import { SECOND, written, type Moment } from '../../../../universe/time/clock';
import { skyJobs, type SkyRequest } from './jobs';
import { SHARPNESS } from './plan';

// source: OURS, clouds are laid afresh for every ten minutes of the world's clock
const LAID_EVERY = 600n * SECOND;
// source: ESTIMATE, the skies of a few worlds that the eye has turned from
const MOST_RESTED = 4;

type Made = Result<VolumeBoundRecord | undefined, AnswerFault>;
interface Held { used: boolean; stands?: Made; sharp: number; place: string; asked?: { key: string; stop: AbortController } }

export function skiesAhead(universe: UniverseAsked, jobs: Pick<Jobs, 'request'>, wake: () => void) {
  const held = new Map<string, Held>();
  let revision = 0;
  async function send(sky: Held, request: SkyRequest, radiusPx: number, stop: AbortController) {
    const answer = await attemptAsync(() => jobs.request<{ result: Made }>(skyJobs, 'sky', request, 'screen', stop.signal, () => radiusPx),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'clouds', why: String(why) }));
    if (stop.signal.aborted) return;
    const made = answer.ok ? answer.value.result : answer;
    // source: OURS, a sky that could not be laid anew leaves the one before it standing
    if (made.ok || !sky.stands?.ok) sky.stands = made;
    else noteFailure('A sky could not be laid anew, and the one before it stands', made.error);
    sky.sharp = request.seen.sharp;
    sky.asked = undefined;
    wake();
  }
  return {
    begin() {
      for (const [address, sky] of held) if (!sky.used && sky.stands?.ok === false) held.delete(address);
      rest(held, { most: MOST_RESTED, drop: sky => { sky.asked?.stop.abort(); } });
    },
    moved() {
      revision++;
      for (const [address, sky] of held) {
        sky.asked?.stop.abort();
        sky.asked = undefined;
        if (!sky.stands?.ok) held.delete(address);
      }
    },
    get late() { return [...held].filter(([, sky]) => sky.used && (sky.asked || sky.sharp < SHARPNESS.length - 1 && sky.stands?.ok !== false)).map(([address]) => address + ' sky'); },
    get held() { return held; },
    need(address: string, moment: Moment, seen: Omit<SkySeen, 'sharp'>, radiusPx: number): Made | undefined {
      const ticks = written(moment - moment % LAID_EVERY), place = JSON.stringify([ticks, seen, revision]);
      const sky = held.get(address) ?? { used: true, sharp: -1, place };
      held.set(address, sky);
      sky.used = true;
      // source: OURS, a sky beside one that stands is laid at the middle sharpness first, so that a flight does not see it fall back to the coarsest
      if (sky.place !== place) { sky.place = place; sky.sharp = sky.stands ? 0 : -1; }
      if (sky.stands?.ok === false || sky.sharp >= SHARPNESS.length - 1) return sky.stands;
      const request: SkyRequest = { seed: universe.seed, how: universe.how, address, ticks, revision, seen: { ...seen, sharp: sky.sharp + 1 } };
      const key = jobKey(skyJobs, 'sky', request);
      if (sky.asked?.key !== key) {
        sky.asked?.stop.abort();
        sky.asked = { key, stop: new AbortController() };
        heard(send(sky, request, radiusPx, sky.asked.stop), 'Sky of ' + address);
      }
      return sky.stands;
    },
  };
}
