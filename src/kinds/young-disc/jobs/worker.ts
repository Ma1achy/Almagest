/** The worker of a young disc's core. Its blocks of numbers are too large to go with each job: they are told once (Crew.know). */
import { answer, type CrewCall, type CrewNews } from '../../../engine/crew';
import { BIRTH_JOBS, tell } from './index';

const run = answer([BIRTH_JOBS]);
self.onmessage = ({ data }: MessageEvent<CrewCall | CrewNews>) => { if ('topic' in data) { tell(data.topic, data.value); return; } const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
