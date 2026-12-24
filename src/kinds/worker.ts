/** The one worker of the engine: every kind's jobs and placing, and those of others who ask the same queue. */
import { answer, type CrewCall } from '../engine/crew';
import type { JobSource } from '../engine/jobs';
import { placing } from '../engine/place';
import { KINDS } from './index';

const OTHERS: readonly JobSource[] = [placing(KINDS)];
const run = answer([...KINDS, ...OTHERS]);
self.onmessage = ({ data }: MessageEvent<CrewCall>) => { const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
