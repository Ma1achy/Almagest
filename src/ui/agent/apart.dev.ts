import { failed, type Result } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';

type Told = Result<unknown, VerbFault>;
export interface ApartAsk { readonly id: number; readonly name: string; readonly ask: Pick<VerbAsk, 'args' | 'flags' | 'how' | 'seed' | 'moment' | 'address' | 'system'> }

let worker: Worker | undefined, last = 0;
const waiting = new Map<number, (told: Told) => void>();
function end(why: string) {
  worker?.terminate();
  worker = undefined;
  for (const answer of waiting.values()) answer(failed({ kind: 'usage', say: 'The answer could not be worked out: ' + why }));
  waiting.clear();
}
export const endApart = () => { end('the question before it was given up. Ask again'); };
function helper(): Worker {
  if (worker) return worker;
  worker = spawn('sums', () => new Worker(new URL('./apart.worker.ts', import.meta.url), { type: 'module' }), end);
  worker.onmessage = ({ data }: MessageEvent<{ id: number; told: Told }>) => { waiting.get(data.id)?.(data.told); waiting.delete(data.id); };
  return worker;
}

export function askApart(name: string, { args, flags, how, seed, moment, address, system }: VerbAsk): Promise<Told> {
  return new Promise(answer => {
    waiting.set(++last, answer);
    helper().postMessage({ id: last, name, ask: { args, flags, how, seed, moment, address, system } } satisfies ApartAsk);
  });
}
