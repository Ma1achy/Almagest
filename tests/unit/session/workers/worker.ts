import { vi } from 'vitest';
import type { BareAnswer, BareMessage, BareRequest, Opening } from '../../../../src/engine/render/frame/choice';
import { StructureJoin } from '../../../../src/engine/render/frame/structure-pieces';
import type { Destination } from '../../../../src/session/workers/address';
import { localWorkers } from './flight';

vi.mock('../../../../src/session/web/reach', async original => ({ ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 0, 0] }));

export async function frameWorker(destination: Destination, ...observe: Parameters<typeof localWorkers>) {
  const structures: NonNullable<BareAnswer['structure']>[] = [], join = new StructureJoin(), replies: BareMessage[] = [], waiting: (() => void)[] = [];
  const scope = {
    onmessage: null! as (message: { data: unknown }) => void,
    postMessage(message: BareMessage, options?: StructuredSerializeOptions) {
      if ('structurePiece' in message) {
        const whole = join.add(structuredClone(message.structurePiece));
        if (whole) structures.push(whole);
        return;
      }
      replies.push(structuredClone(message, options));
      waiting.splice(0).forEach(tell => { tell(); });
    },
  };
  localWorkers(...observe);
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
  const ask = async (request: BareRequest) => { await new Promise(done => setTimeout(done, 0)); scope.onmessage({ data: request }); return next((m): m is BareAnswer => 'reading' in m); };
  return { next, ask, structures, postMessage: (data: unknown) => scope.onmessage({ data }) };
}

export async function pageWorker(destination: Destination) {
  const { next, ask, structures } = await frameWorker(destination);
  const { opened } = await next((m): m is { opened: Opening } => 'opened' in m);
  return { opened, ask, structures };
}
