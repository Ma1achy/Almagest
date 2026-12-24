import { answer, type CrewCall } from '../engine/crew';
import { KINDS } from './index';

const run = answer(KINDS);
self.onmessage = ({ data }: MessageEvent<CrewCall>) => { const { reply, move } = run(data); self.postMessage(reply, { transfer: move }); };
