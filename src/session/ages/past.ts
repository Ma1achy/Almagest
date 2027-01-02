import { attemptAsync, succeeded } from '../../core/result';
import { hasWorkers, work } from '../../engine/run/jobs/index';
import type { Jobs } from '../../engine/run/jobs/queue';
import { visitFor } from '../../search/distance/galaxy';
import type { Answer, UniverseAsked } from '../../universe/address/faces';
import { knowsPast, lifeOfSystem, type SystemPast } from '../../universe/ages/system';
import { takePast } from '../../universe/ages/told';
import type { Spec } from '../../universe/systems/record';
import { catalogueJobs, pastNote, type PastAsk } from '../workers/catalogue-plan';

export async function pastSoon(jobs: Jobs, { spec }: PastAsk, makesLaid = false): Promise<Answer<SystemPast>> {
  // source: MEASURED in Node (2 January 2027), the past of the Solar System takes 23 ms, and on the opening's way it stood seconds behind the work of galaxies; a laid star is known from its record, so the frame worker answers itself
  if (makesLaid && spec.laid || knowsPast(spec)) return succeeded(lifeOfSystem(spec).past);
  const made = await attemptAsync(() => jobs.request<SystemPast>(catalogueJobs, 'past', { spec } satisfies PastAsk, 'pressed'),
    why => ({ kind: 'not-loaded', face: 'ages', why: String(why) } as const));
  if (made.ok) takePast({ spec, past: made.value });
  return made;
}

// source: OURS, the past of a star is made by one hand for the page, the frame worker and all hands; without hands whoever reads it makes it
export async function pastHere({ seed, how }: UniverseAsked, spec: Spec): Promise<Answer<void>> {
  if (!hasWorkers() || knowsPast(spec)) return succeeded(undefined);
  const visit = visitFor(seed, how);
  const past = visit ? await visit.past({ spec }) : await pastSoon(work(), { spec });
  if (!past.ok) return past;
  if (visit) {
    takePast({ spec, past: past.value });
    const { topic, name, value } = pastNote({ spec }, past.value);
    work().know(topic, name, value);
  }
  return succeeded(undefined);
}
