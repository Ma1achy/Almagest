/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import '../makers/alien/ossar-code';
import { cloudJobs } from '../engine/body/cloud-work';
import { systemJobs } from '../engine/body/system-work';
import { planetJobs } from './planet/living/work';
import { giantJobs } from './planet/giants/jobs';
import { stirring } from '../engine/volume/tiles';
import { slices } from '../engine/slices';
import { READY, type CrewCall, type CrewNews, type CrewStep } from '../engine/crew';
import { prebuilt } from '../engine/surface/prebuilt';
import { GROUND_MAP } from '../engine/fields/near';
import { takeMap, type MapNote } from './planet/living/relief';
import type { JobSource } from '../engine/jobs';
import { placing } from '../engine/place';
import { growing } from '../engine/skeleton';
import { galaxyJobs } from '../engine/galaxy-work';
import { webTileJobs } from '../engine/web-work';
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

const sourcesOf = (kinds: typeof KINDS, place: typeof placing): JobSource[] => [
  ...kinds, place(kinds), growing(kinds), galaxyJobs, webTileJobs, ...solidsOf(kinds), stirring, EARLY, WEB, smallWork, starLight, auroraSource,
  crustJobs, feedingJobs, threadJobs, lineJobs, shellJobs, planetJobs, giantJobs, systemJobs, cloudJobs,
];
const sources = sourcesOf(KINDS, placing);
const pool = import.meta.glob<string>('../../assets/mesh-*.lod', { eager: true, query: '?url', import: 'default' });
const run = slices(sources, prebuilt(pool, url => {
  const request = new XMLHttpRequest();
  request.open('GET', url, false);
  request.responseType = 'arraybuffer';
  try { request.send(); } catch { return undefined; }
  return request.status === 200 ? request.response : undefined;
}));
let changed: Promise<void | { error: string }> | undefined;

self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) {
    if (data.topic === GROUND_MAP) takeMap(data.value as MapNote);
    if (import.meta.env.DEV && data.topic === 'kind edit') {
      const edit = import('../../tools/page/worker-edit').then(m => m.workerEdit(Number(data.value))).then(next => {
        if (changed === edit) sources.splice(0, sources.length, ...sourcesOf(next.KINDS, next.placing));
      }).catch(error => ({ error: String(error) }));
      changed = edit;
    }
    return;
  }
  if (import.meta.env.DEV && changed && !('step' in data)) {
    const failure = await changed;
    if (failure) { self.postMessage({ id: data.id, ...failure }); return; }
  }
  const result = await run(data);
  if (result) self.postMessage(result.reply, { transfer: result.move });
};
self.postMessage(READY);
