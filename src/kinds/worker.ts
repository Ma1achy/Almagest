/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import '../makers/alien/ossar-code';
import { cloudJobs } from '../engine/body/cloud-worker';
import { systemJobs } from '../engine/body/system-work';
import { planetJobs } from './planet/living/worker';
import { giantJobs } from './planet/giants/worker';
import { slices } from '../engine/slices';
import type { CrewCall, CrewNews, CrewStep } from '../engine/crew';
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

const OTHERS: readonly JobSource[] = [placing(KINDS), ...solidsOf(KINDS), EARLY, WEB, smallWork, starLight, auroraSource, crustJobs, feedingJobs, threadJobs, lineJobs, shellJobs];
const run = slices([...KINDS, ...OTHERS, planetJobs, giantJobs, systemJobs, cloudJobs]);
self.onmessage = async ({ data }: MessageEvent<CrewCall | CrewNews | CrewStep>) => {
  if ('topic' in data) {
    if (data.topic === GROUND_MAP) takeMap(data.value as MapNote);
    return;
  }
  const result = await run(data);
  if (result) self.postMessage(result.reply, { transfer: result.move });
};
