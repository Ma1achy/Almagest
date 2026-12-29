import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { answering, noteFault } from '../../../core/workers/spawn';
import type { Cost, Shelf } from './shelf';

export type WorkState = 'hidden' | 'visible' | 'pressure';
export interface WorkPort { workState?: WorkState; shelfPort?: MessagePort; savedWork?: boolean }
type Request = { id: number; name: string; made?: object; cost?: Cost };
type Reply = Result<object | undefined, { kind: 'copy'; why: string }>;
type Response = { id: number; reply: Reply };

const copyFault = (cause: unknown) => ({ kind: 'copy' as const, why: String(cause) });

export function shareShelf(port: MessagePort, shelf: Shelf, build: string) {
  port.onmessage = answering(async ({ data: { id, name, made, cost } }: MessageEvent<Request>) => {
    const key = build + '|' + name;
    if (made) shelf.give(key, made, cost);
    const reply = succeeded(made ? undefined : await shelf.take(key));
    const sent = attempt(() => port.postMessage({ id, reply } satisfies Response), copyFault);
    if (!sent.ok) port.postMessage({ id, reply: failed(sent.error) } satisfies Response);
  });
}

export function workerShelf(port: MessagePort, control?: (state: WorkState) => void): Pick<Shelf, 'through'> {
  let next = 0;
  const waiting = new Map<number, (reply: Reply) => void>();
  port.onmessage = ({ data }: MessageEvent<Response | { state: WorkState }>) => {
    if ('state' in data) { control?.(data.state); return; }
    const { id, reply } = data;
    waiting.get(id)?.(reply);
    waiting.delete(id);
  };
  const send = (name: string, made?: object, cost?: Cost) => new Promise<Reply>(done => {
    const id = ++next;
    const sent = attempt(() => port.postMessage({ id, name, made, cost } satisfies Request), copyFault);
    if (sent.ok) waiting.set(id, done);
    else done(failed(sent.error));
  });
  return {
    async through(name, make, cost) {
      const had = await send(name);
      if (!had.ok) noteFault('Saved work could not be copied. It will be made again.', had.error.why);
      else if (had.value) return had.value;
      const made = await make();
      const saved = await send(name, made, cost?.(made));
      if (!saved.ok) noteFault('This work is available only for this visit.', saved.error.why);
      return made;
    },
  };
}
