/** The old makers of weather and cloud, away from the page's thread. */
import { answering } from '../../core/spawn';
import { browserShelf } from '../../engine/memory/shelf';
import { Desk, type Ask, type Tell } from './desk';

const desk = new Desk((t: Tell, give: Transferable[] = []) => { (self as unknown as { postMessage(m: Tell, give: Transferable[]): void }).postMessage(t, give); }, browserShelf());
self.onmessage = answering<MessageEvent<Ask>>(({ data }) => desk.ask(data));
