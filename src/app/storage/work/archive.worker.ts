import { answering } from '../../../core/workers/spawn';
import { shareShelf } from '../../../engine/run/memory/port';
import { workStore } from './index';
import type { StoreAsk, StoreNews } from './link';

const tell = (news: StoreNews) => { self.postMessage(news); };
const opened = workStore(self);

self.onmessage = answering(async ({ data: { port, build } }: MessageEvent<StoreAsk>) => {
  const store = await opened;
  if (store.ok) store.value.onFault = fault => { tell({ fault: 'cause' in fault ? { ...fault, cause: String(fault.cause) } : fault }); };
  else tell({ fault: 'cause' in store.error ? { ...store.error, cause: String(store.error.cause) } : store.error });
  shareShelf(port, store.ok ? store.value : { take: () => Promise.resolve(undefined), give() {} }, build);
});
