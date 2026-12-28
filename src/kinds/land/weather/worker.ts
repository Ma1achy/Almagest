import { answering } from '../../../core/workers/spawn';
import { browserShelf } from '../../../engine/run/memory/shelf';
import { Desk, type Ask, type Tell } from './desk';

const desk = new Desk((t: Tell, give: Transferable[] = []) => { self.postMessage(t, { transfer: give }); }, browserShelf());
self.onmessage = answering<MessageEvent<Ask>>(({ data }) => desk.ask(data));
