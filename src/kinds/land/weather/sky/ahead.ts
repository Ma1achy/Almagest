import { attemptAsync, succeeded, type Result } from '../../../../core/result';
import { rest } from '../../../../core/memory/rested';
import { heard } from '../../../../core/workers/spawn';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { SkySeen } from '../../../../engine/render/volume/clouds/gives';
import { jobKey, type Jobs, type Reason } from '../../../../engine/run/jobs/queue';
import type { Answer, AnswerFault, UniverseAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import { SECOND, written, type Moment } from '../../../../universe/time/clock';
import { airKey, startAir, type AirReading } from './air';
import { skyJobs, type MadeSky, type ReadyRequest, type SkyRequest } from './jobs';
import { lastSharp, nextSharp, texelFor } from './plan';
import { settle } from './settle';

// source: OURS, clouds are laid afresh for every ten minutes of the world's clock
const LAID_EVERY = 600n * SECOND;
// source: ESTIMATE, the skies of a few worlds that the eye has turned from
const MOST_RESTED = 4;

type Made = Result<VolumeBoundRecord | undefined, AnswerFault>;
interface Held {
  used: boolean;
  stands?: Extract<Made, { ok: true }>;
  refused?: { key: string; answer: Extract<Made, { ok: false }> };
  sharp: number;
  last: number;
  texelKm?: number;
  place: string;
  air?: AirReading;
  asked?: { key: string; stop: AbortController };
}

function stopAir(sky: Held): void {
  sky.air?.stop.abort();
  sky.air = undefined;
}

export function readySky(jobs: Pick<Jobs, 'request'>, world: ReadyRequest, reason: Reason, errorPx?: () => number): void {
  const asked = attemptAsync(() => jobs.request(skyJobs, 'sky-ready', world, { reason, of: world.address }, undefined, errorPx), why => ({ kind: 'not-ready', why: String(why) } as const));
  heard(asked, 'The hand for the sky of ' + world.address);
}

export function skiesAhead(universe: UniverseAsked, jobs: Pick<Jobs, 'request' | 'kept' | 'hands'>, wake: () => void, editsOf: (address: string) => Promise<Answer<string>>) {
  const held = new Map<string, Held>();
  const edits: (readonly string[])[] = [], revisionOf = (address: string) => edits.filter(places => touches(places, address)).length;
  function airFor(sky: Held, { seen: omitted, ...world }: SkyRequest, radiusPx: number, moment: Moment) {
    return sky.air ??= startAir(jobs, world, radiusPx, moment);
  }
  async function laid(sky: Held, asked: Omit<SkyRequest, 'changes'>, radiusPx: number, moment: Moment, signal: AbortSignal): Promise<Made | undefined> {
    const edits = await editsOf(asked.address);
    if (signal.aborted) return;
    if (!edits.ok) return edits;
    const request: SkyRequest = { ...asked, changes: edits.value };
    if (!request.seen.sharp) {
      const sketch = jobs.request<MadeSky>(skyJobs, 'sky', request, 'screen', signal, () => radiusPx);
      if (sky.last > 0) airFor(sky, request, radiusPx, moment);
      return (await sketch).result;
    }
    const known = await jobs.kept<MadeSky>(skyJobs, 'sky', request);
    if (signal.aborted) return;
    if (known) return known.result;
    const reading = airFor(sky, request, radiusPx, moment), air = await reading.answer;
    if (!air.ok && sky.air === reading) stopAir(sky);
    if (signal.aborted) return;
    if (!air.ok) return air;
    if (!air.value) return succeeded(undefined);
    return settle(jobs, request, air.value, signal, radiusPx, record => {
      sky.stands = succeeded(record);
      wake();
    });
  }
  async function send(sky: Held, request: Omit<SkyRequest, 'changes'>, radiusPx: number, moment: Moment, { key, stop }: NonNullable<Held['asked']>) {
    const answer = await attemptAsync(() => laid(sky, request, radiusPx, moment, stop.signal), (why): AnswerFault => ({ kind: 'not-loaded', face: 'clouds', why: String(why) }));
    const made = answer.ok ? answer.value : answer;
    if (stop.signal.aborted || !made) return;
    if (made.ok) {
      sky.stands = made;
      sky.sharp = request.seen.sharp;
    } else {
      if (!request.seen.sharp) stopAir(sky);
      sky.refused = { key, answer: made };
    }
    sky.asked = undefined;
    wake();
  }
  return {
    begin() {
      for (const [address, sky] of held) {
        if (sky.used) continue;
        if (!sky.stands && sky.refused) held.delete(address);
        if (sky.air?.pending) {
          sky.asked?.stop.abort();
          sky.asked = undefined;
          stopAir(sky);
        }
      }
      rest(held, { most: MOST_RESTED, drop: sky => { sky.asked?.stop.abort(); } });
    },
    // source: OURS, an edit counts for its own world alone, also while the sky of that world is not held, and lays no other anew
    moved(places: readonly string[]): boolean {
      edits.push(places);
      const all = [...held].filter(([address]) => touches(places, address));
      for (const [address, sky] of all) {
        stopAir(sky);
        sky.asked?.stop.abort();
        sky.asked = undefined;
        sky.refused = undefined;
        if (!sky.stands) held.delete(address);
      }
      return all.length > 0;
    },
    get late() { return [...held].filter(([, sky]) => sky.used && (sky.asked || sky.sharp < sky.last && !sky.refused)).map(([address]) => address + ' sky'); },
    get held() { return held; },
    fault(address: string) { return held.get(address)?.refused?.answer.error; },
    need(address: string, moment: Moment, from: Omit<SkySeen, 'sharp' | 'texelKm'>, radiusPx: number, { radiusKm, pixelKm }: { readonly radiusKm: number; readonly pixelKm: number }): Made | undefined {
      const before = held.get(address), texelKm = texelFor(from, radiusKm, pixelKm, before?.texelKm), seen = { ...from, ...texelKm && { texelKm } };
      const ticks = written(moment - moment % LAID_EVERY), revision = revisionOf(address), place = JSON.stringify([ticks, seen, revision]), last = lastSharp(seen, radiusKm);
      const sky: Held = before ?? { used: true, sharp: -1, place, last, texelKm };
      held.set(address, sky);
      sky.used = true;
      // source: OURS, a sky beside one that stands is laid at the middle sharpness first, so that a flight does not see it fall back to the coarsest
      if (sky.place !== place) Object.assign(sky, { place, last, texelKm, sharp: sky.stands ? Math.min(1, last - 1) : -1 });
      if (sky.sharp >= sky.last) return sky.stands;
      const request = { seed: universe.seed, how: universe.how, address, ticks, revision, seen: { ...seen, sharp: nextSharp(seen, sky.sharp, sky.last) } };
      const key = jobKey(skyJobs, 'sky', request);
      if (sky.refused?.key === key) return sky.stands?.value ? sky.stands : sky.refused.answer;
      if (sky.asked?.key !== key) {
        sky.asked?.stop.abort();
        if (sky.air && sky.air.key !== airKey(request)) stopAir(sky);
        sky.refused = undefined;
        sky.asked = { key, stop: new AbortController() };
        heard(send(sky, request, radiusPx, moment, sky.asked), 'Sky of ' + address);
      }
      return sky.stands;
    },
  };
}
