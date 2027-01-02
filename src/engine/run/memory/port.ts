import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { answering, heard, noteFault } from '../../../core/workers/spawn';
import { pieceBegins } from '../../../core/tape/pieces';
import type { Cost, WorkShelf } from './shelf';

export type WorkState = 'hidden' | 'visible' | 'pressure';
export interface WorkPort { workState?: WorkState; statePort?: MessagePort; savedPort?: MessagePort; chipPort?: MessagePort }
type Request = { id: number; name: string; made?: object; cost?: Cost };
type Reply = Result<object | undefined, { kind: 'copy'; why: string }>;
type Response = { id: number; reply: Reply };

const copyFault = (cause: unknown) => ({ kind: 'copy' as const, why: String(cause) });

export function shareShelf(port: MessagePort, shelf: Pick<WorkShelf, 'take' | 'give'>) {
  port.onmessage = answering(async ({ data: { id, name, made, cost } }: MessageEvent<Request>) => {
    if (made) shelf.give(name, made, cost);
    const reply = succeeded(made ? undefined : await shelf.take(name));
    const sent = attempt(() => port.postMessage({ id, reply } satisfies Response), copyFault);
    if (!sent.ok) port.postMessage({ id, reply: failed(sent.error) } satisfies Response);
  });
}

export type PageWord = { state: WorkState } | { shelfLost: string };
export function hearPage(port: MessagePort, control: (state: WorkState) => void, lost: (why: string) => void) {
  port.onmessage = ({ data }: MessageEvent<PageWord>) => {
    if ('state' in data) control(data.state); else lost(data.shelfLost);
  };
}

export function shelfAt(port: MessagePort): WorkShelf & { lose(why: string): void } {
  let next = 0, gone: string | undefined;
  const waiting = new Map<number, (reply: Reply) => void>();
  port.onmessage = ({ data: { id, reply } }: MessageEvent<Response>) => {
    pieceBegins('word of the shelf');
    waiting.get(id)?.(reply);
    waiting.delete(id);
  };
  const send = (name: string, made?: object, cost?: Cost) => new Promise<Reply>(done => {
    if (gone !== undefined) { done(succeeded(undefined)); return; }
    const id = ++next;
    const sent = attempt(() => port.postMessage({ id, name, made, cost } satisfies Request), copyFault);
    if (sent.ok) waiting.set(id, done);
    else done(failed(sent.error));
  });
  const take = async (name: string) => {
    const had = await send(name);
    if (!had.ok) noteFault('Saved work could not be copied. It will be made again.', had.error.why);
    return had.ok ? had.value : undefined;
  };
  const give = (name: string, made: object, cost?: Cost) => {
    heard(send(name, made, cost).then(saved => {
      if (!saved.ok) noteFault('This work is available only for this visit.', saved.error.why);
    }), 'Keeping work for another visit');
  };
  return {
    take, give,
    lose(why) {
      gone = why;
      for (const done of waiting.values()) done(failed(copyFault(why)));
      waiting.clear();
    },
    async through(name, make, cost) {
      const had = await take(name);
      if (had) return had;
      const made = await make();
      give(name, made, cost?.(made));
      return made;
    },
  };
}
