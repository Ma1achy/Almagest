import { failed } from '../../core/result';
import { fieldReply, type FieldReply } from '../../search/field/reply';
import { spawn } from '../../core/workers/spawn';
import type { FieldPage } from '../../search/field/page';
import type { FieldRequest } from '../../search/field/service';

export type AskField = (request: FieldRequest) => Promise<FieldReply>;

export function fieldAsker(make = () => new Worker(new URL('../../search/find/match.worker.ts', import.meta.url), { type: 'module' })): AskField {
  let worker: Worker | undefined, next = 1;
  const waits = new Map<number, (reply: FieldReply) => void>();
  const begin = () => {
    const made = spawn('Fields', make, why => {
      worker = undefined;
      for (const wait of waits.values()) wait(failed({ kind: 'worker', message: why }));
      waits.clear();
    });
    made.onmessage = ({ data }: MessageEvent<{ id: number; page?: FieldPage; error?: string }>) => {
      const wait = waits.get(data.id);
      waits.delete(data.id);
      wait?.(fieldReply(data));
    };
    return made;
  };
  return request => new Promise(yes => {
    const id = next++;
    waits.set(id, yes);
    (worker ??= begin()).postMessage({ do: 'field', id, request });
  });
}
