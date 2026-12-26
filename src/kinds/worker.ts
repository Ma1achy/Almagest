/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import '../alien/ossar-code';
import { answer, type CrewCall, type CrewNews } from '../engine/crew';
import { GROUND_MAP } from '../engine/fields/near';
import { takeMap, type MapNote } from '../photometric/body/living/relief';
import type { JobSource } from '../engine/jobs';
import { placing } from '../engine/place';
import { auroraSource } from '../aurora/index';
import { EARLY, WEB } from '../early/jobs';
import { smallWork } from '../small/pages';
import { starLight } from '../photometric/body/star-light';
import { solidsOf } from '../engine/solid/near';
import { crustJobs } from '../photometric/body/crust';
import { feedingJobs } from '../photometric/body/feeding';
import { shellJobs } from '../photometric/body/shell-points';
import { lineJobs } from '../photometric/body/white-corona';
import { threadJobs } from '../photometric/body/corona';
import { KINDS } from './index';

const OTHERS: readonly JobSource[] = [placing(KINDS), ...solidsOf(KINDS), EARLY, WEB, smallWork, starLight, auroraSource, crustJobs, feedingJobs, threadJobs, lineJobs, shellJobs];
const run = answer([...KINDS, ...OTHERS]);
self.onmessage = ({ data }: MessageEvent<CrewCall | CrewNews>) => { if ('topic' in data) { if (data.topic === GROUND_MAP) takeMap(data.value as MapNote); return; } const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
