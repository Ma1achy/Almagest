import { spawn } from '../../core/spawn';
import type { FieldPage } from '../../search/field-page';
import type { FieldRequest } from '../../search/field-service';

export type AskField = (request: FieldRequest) => Promise<FieldPage>;

/** Pages of the register from the thread that samples it, begun with the first page asked. */
export function fieldAsker(make = () => new Worker(new URL('../../search/worker.ts', import.meta.url), { type: 'module' })): AskField {
  let worker: Worker | undefined, next = 1;
  const waits = new Map<number, { yes(page: FieldPage): void; no(error: Error): void }>();
  const begin = () => {
    const made = spawn('Fields', make, why => {
      worker = undefined;
      for (const wait of waits.values()) wait.no(Error(why));
      waits.clear();
    });
    made.onmessage = ({ data }: MessageEvent<{ id: number; page?: FieldPage; error?: string }>) => {
      const wait = waits.get(data.id);
      waits.delete(data.id);
      if (data.page) wait?.yes(data.page);
      else wait?.no(Error(data.error));
    };
    return made;
  };
  return request => new Promise((yes, no) => {
    const id = next++;
    waits.set(id, { yes, no });
    (worker ??= begin()).postMessage({ do: 'field', id, request });
  });
}
