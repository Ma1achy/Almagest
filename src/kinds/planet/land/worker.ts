/** Makes ground: for whoever asks by number (store.ts), and as one of a crew (engine/crew.ts). Each job says all that its page depends on. */
import '../../../makers/alien/ossar-code';
import { answer, type CrewCall, type CrewNews } from '../../../engine/crew';
import { GROUND_MAP } from '../../../engine/fields/near';
import { arraysOf } from '../../../engine/jobs';
import { takeMap, type MapNote } from '../living/relief';
import { groundPages, makeGroundPage, makeGroundPatch, type PageJob } from './page-job';

export type { PageJob };
const run = answer([groundPages]);
self.onmessage = ({ data }: MessageEvent<{ id: number; job: PageJob; side?: number } | MapNote | CrewCall | CrewNews>) => {
  if ('topic' in data) {
    if (data.topic === GROUND_MAP) takeMap(data.value as MapNote);
    return;
  }
  if ('source' in data) {
    const { reply, move } = run(data);
    self.postMessage(reply, { transfer: move });
    return;
  }
  if ('map' in data) { takeMap(data); return; }
  const { id, job, side } = data;
  try {
    const { ms, ...page } = side ? makeGroundPatch(job, side) : makeGroundPage(job);
    self.postMessage({ id, page, ms }, { transfer: arraysOf(page) });
  } catch (e) { self.postMessage({ id, error: e instanceof Error ? e.stack ?? e.message : String(e) }); }
};
