/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import '../alien/ossar-code';
import { answer, type CrewCall, type CrewNews } from '../engine/crew';
import { GROUND_MAP } from '../engine/fields/near';
import { takeMap, type MapNote } from '../photometric/body/living/relief';
import type { JobSource } from '../engine/jobs';
import { placing } from '../engine/place';
import { EARLY, WEB } from '../early/jobs';
import { smallWork } from '../small/pages';
import { starLight } from '../photometric/body/star-light';
import { STAR_LIFE_WORK } from '../star-life/jobs';
import { KINDS } from './index';

const OTHERS: readonly JobSource[] = [placing(KINDS), EARLY, WEB, smallWork, starLight, STAR_LIFE_WORK];
const run = answer([...KINDS, ...OTHERS]);
self.onmessage = ({ data }: MessageEvent<CrewCall | CrewNews>) => { if ('topic' in data) { if (data.topic === GROUND_MAP) takeMap(data.value as MapNote); return; } const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
