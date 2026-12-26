/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import '../makers/alien/ossar-code';
import { prebuilt } from '../engine/surface/prebuilt';
import { answer, type CrewCall, type CrewNews } from '../engine/crew';
import { GROUND_MAP } from '../engine/fields/near';
import { takeMap, type MapNote } from './planet/living/relief';
import type { JobSource } from '../engine/jobs';
import { placing } from '../engine/place';
import { auroraSource } from './aurora/index';
import { EARLY, WEB } from './early/jobs';
import { smallWork } from './small/pages';
import { starLight } from './star/star-light';
import { solidsOf } from '../engine/solid/near';
import { crustJobs } from './star/crust';
import { feedingJobs } from './star/feeding';
import { shellJobs } from './star/shell-points';
import { lineJobs } from './star/white-corona';
import { threadJobs } from './star/corona';
import { KINDS } from './index';

const OTHERS: readonly JobSource[] = [EARLY, WEB, smallWork, starLight, auroraSource, crustJobs, feedingJobs, threadJobs, lineJobs, shellJobs];
const pool = import.meta.glob<string>('../../assets/mesh-*.lod', { eager: true, query: '?url', import: 'default' });
const run = answer([...KINDS, placing(KINDS), ...solidsOf(KINDS), ...OTHERS], prebuilt(pool, url => {
  const request = new XMLHttpRequest();
  request.open('GET', url, false);
  request.responseType = 'arraybuffer';
  try { request.send(); } catch { return undefined; }
  return request.status === 200 ? request.response : undefined;
}));
let changed: Promise<typeof run> | undefined;

self.onmessage = ({ data }: MessageEvent<CrewCall | CrewNews>) => {
  if ('topic' in data) {
    if (data.topic === GROUND_MAP) takeMap(data.value as MapNote);
    if (import.meta.env.DEV && data.topic === 'kind edit') {
      changed = import('../../tools/page/worker-edit').then(m => m.workerEdit(Number(data.value), OTHERS));
    }
    return;
  }
  const respond = (work: typeof run) => {
    const { reply, move } = work(data);
    self.postMessage(reply, { transfer: move });
  };
  if (import.meta.env.DEV && changed) {
    void changed.then(respond, error => self.postMessage({ id: data.id, error: String(error) }));
  } else respond(run);
};
