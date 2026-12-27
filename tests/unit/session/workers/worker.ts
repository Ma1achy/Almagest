import { vi } from 'vitest';
import type { BareAnswer, BareMessage, BareRequest, Opening } from '../../../../src/engine/choice';
import type { Destination } from '../../../../src/session/bare/address';
import { localWorkers } from './flight';

/** Of the web only the tiles that the eye is in. */
vi.mock('../../../../src/session/web/reach', async original => ({ ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 0, 0] }));

/** The page's worker on this thread, with one maker beside it that has no thread of its own either. */
export async function pageWorker(destination: Destination) {
  const replies: BareMessage[] = [], waiting: (() => void)[] = [];
  const scope = {
    onmessage: null! as (message: { data: unknown }) => void,
    postMessage(message: BareMessage, options?: StructuredSerializeOptions) {
      replies.push(structuredClone(message, options));
      waiting.splice(0).forEach(tell => { tell(); });
    },
  };
  localWorkers();
  vi.stubGlobal('self', scope);
  vi.resetModules();
  await import('../../../../src/session/workers/address.worker');
  scope.onmessage({ data: destination });
  const next = async <T extends BareMessage>(is: (m: BareMessage) => m is T): Promise<T> => {
    for (;;) {
      const at = replies.findIndex(is);
      if (at >= 0) return replies.splice(0, at + 1).at(-1) as T;
      await new Promise<void>(resolve => { waiting.push(resolve); });
    }
  };
  const { opened } = await next((m): m is { opened: Opening } => 'opened' in m);
  // Its makers and their clocks have a turn between two pictures.
  const ask = async (request: BareRequest) => { await new Promise(done => setTimeout(done, 0)); scope.onmessage({ data: request }); return next((m): m is BareAnswer => 'reading' in m); };
  return { opened, ask };
}
