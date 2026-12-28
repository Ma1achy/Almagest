import { answer, type CrewCall, type CrewNews } from '../../../../engine/run/jobs/crew';
import { BIRTH_JOBS, tell } from './index';

const run = answer([BIRTH_JOBS]);
self.onmessage = ({ data }: MessageEvent<CrewCall | CrewNews>) => { if ('topic' in data) { tell(data.topic, data.value); return; } const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
