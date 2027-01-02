import { attempt, failed } from '../../core/result';
import { fieldReply, type FieldReply } from '../../search/field/reply';
import { spawn } from '../../core/workers/spawn';
import type { FieldPage } from '../../search/field/page';
import type { UniverseChanges } from '../../names/change/updates';
import type { FieldRequest } from '../../search/field/service';

export type AskField = (request: FieldRequest) => Promise<FieldReply>;

export function fieldAsker(make = () => new Worker(new URL('../../search/find/match.worker.ts', import.meta.url), { type: 'module' }), changes?: UniverseChanges): AskField {
  let worker: Worker | undefined, next = 1, seed: number | undefined, version: number | undefined;
  const waits = new Map<number, (reply: FieldReply) => void>();
  const lose = (message: string) => {
    worker?.terminate();
    worker = undefined;
    seed = version = undefined;
    for (const wait of waits.values()) wait(failed({ kind: 'worker', message }));
    waits.clear();
  };
  const begin = () => {
    const made = spawn('Fields', make, why => {
      if (worker === made) lose(why);
    });
    made.onmessage = ({ data }: MessageEvent<{ id: number; page?: FieldPage; error?: string }>) => {
      const wait = waits.get(data.id);
      waits.delete(data.id);
      wait?.(fieldReply(data));
    };
    return made;
  };
  return ({ edits, ...request }) => new Promise(yes => {
    const id = next++;
    waits.set(id, yes);
    const sent = attempt(() => {
      const hand = worker ??= begin();
      if (request.address.seed !== seed) {
        seed = request.address.seed;
        version = undefined;
        hand.postMessage({ do: 'open', seed });
      }
      const revision = edits ? request.address.changes : changes?.seed === seed ? changes.version : undefined;
      if (revision !== undefined && revision !== version) {
        const visible = edits ?? changes!.visible();
        hand.postMessage({ do: 'changes', records: visible.changes, tiles: visible.tiles });
        version = revision;
      }
      hand.postMessage({ do: 'field', id, request });
    }, cause => ({ kind: 'worker', message: String(cause) }));
    if (!sent.ok) lose(sent.error.message);
  });
}
