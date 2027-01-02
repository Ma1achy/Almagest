import { WEATHER_LAW } from '../../../../makers/land/weather/law';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { failed } from '../../../../core/result';
import { atPlace, worldOf } from '../../../../engine/run/fields/addressed';
import { fallsRound, type FallPlace, type Falls } from '../../../../engine/render/particles/nearby';
import type { Answer, Take, UniverseAsked } from '../../../../universe/address/faces';
import { read } from '../../../../universe/time/clock';

export interface FallRequest extends UniverseAsked { address: string; ticks: string; revision: number; place: FallPlace; bands: Bands }
// source: an arrival on the twin at a shore of seed 1, rain and spray round one eye took .2 to .5 s of the worker that makes every picture, and the first time 2.6 s
const plan = { world: worldOf, estimateMs: 400, keep: 'fall-2 ' + WEATHER_LAW };
export const fallJobs = { id: 'cloud-volumes', jobs: { fall: plan } };

export const openFallJob = (takeFor: (universe: UniverseAsked) => Take) => ({ ...plan, run: async ({ address, ticks, seed, how, place, bands }: FallRequest): Promise<Answer<Falls>> => {
  const moment = read(ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'cloud clock', says: moment.error.message });
  const take = takeFor({ seed, how }), asked = { address, moment: moment.value };
  const particles = await atPlace(take, 'particles', asked);
  if (!particles.ok) return particles;
  const clouds = await atPlace(take, 'clouds', asked);
  return clouds.ok ? fallsRound(particles.value, place, undefined, { clouds: clouds.value, bands }) : clouds;
} });
