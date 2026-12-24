/** Workers for jobs.ts. Each holds one job at a time; one that hangs is stopped and replaced. */
import type { Made } from './kind';
import type { Crew } from './jobs';

export interface CrewCall { kind: string; job: string; data: unknown }
export type CrewReply = { made: Made } | { error: string };
interface Hand { worker: Worker; busy: boolean }

/** Longer than this, or than twenty times its own estimate, and a job is taken for hung. */
const LONGEST_MS = 20000;

export function workerCrew(make: () => Worker, size = Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3))): Crew {
  const hands: Hand[] = [];
  return {
    size,
    run: (kind, job, data, estimateMs) => new Promise<Made>((yes, no) => {
      let h = hands.find(x => !x.busy);
      if (!h) hands.push(h = { worker: make(), busy: false });
      const hand = h, { worker } = hand;
      hand.busy = true;
      const end = () => { clearTimeout(timer); worker.onmessage = worker.onerror = null; hand.busy = false; };
      const lose = (why: string) => { end(); worker.terminate(); hands.splice(hands.indexOf(hand), 1); no(new Error(why)); };
      const timer = setTimeout(() => lose(`no answer after ${Math.max(LONGEST_MS, 20 * estimateMs)} ms`), Math.max(LONGEST_MS, 20 * estimateMs));
      worker.onmessage = ({ data: r }: MessageEvent<CrewReply>) => { end(); if ('made' in r) yes(r.made); else no(new Error(r.error)); };
      worker.onerror = e => lose(e.message || 'the worker did not start');
      worker.postMessage({ kind, job, data } satisfies CrewCall);
    }),
    stop: () => { for (const h of hands.splice(0)) h.worker.terminate(); },
  };
}

/** The worker's side. The list of kinds is handed in: the engine names none. */
export function answer(kinds: readonly { id: string; jobs?: Readonly<Record<string, { run(r: any): Made }>> }[]): (call: CrewCall) => { reply: CrewReply; move: Transferable[] } {
  return ({ kind, job, data }) => {
    try {
      const work = kinds.find(k => k.id === kind)?.jobs?.[job];
      if (!work) throw new Error(`No job '${job}' of '${kind}'`);
      const made = work.run(data);
      return { reply: { made }, move: [made.index.buffer, made.words.buffer] };
    } catch (e) { return { reply: { error: e instanceof Error ? e.stack ?? e.message : String(e) }, move: [] }; }
  };
}
