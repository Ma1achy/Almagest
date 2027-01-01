import { spawn } from '../../../core/workers/spawn';
import { shelfAt } from '../../../engine/run/memory/port';
import { noteShelf, type PageShelf, type ShelfFault } from '../../../engine/run/memory/shelf';

export interface StoreAsk { port: MessagePort }
export interface StoreNews { fault: ShelfFault }

export function linkedStore(start = () => new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' })): PageShelf {
  const links: ((why: string) => void)[] = [];
  let gone: string | undefined;
  const worker = spawn('finished work', start, why => {
    gone = why;
    noteShelf({ kind: 'unreadable', cause: why });
    for (const lost of links.splice(0)) lost(why);
  });
  worker.onmessage = ({ data }: MessageEvent<StoreNews>) => { noteShelf(data.fault); };
  const share: PageShelf['share'] = (port, lost) => {
    if (gone !== undefined) { lost(gone); return; }
    links.push(lost);
    worker.postMessage({ port } satisfies StoreAsk, [port]);
  };
  const { port1, port2 } = new MessageChannel(), own = shelfAt(port1);
  share(port2, why => { own.lose(why); });
  return { ...own, share };
}
