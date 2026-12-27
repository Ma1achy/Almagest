import { failed, succeeded, type Result } from '../../core/result';
import type { Inquiry } from '../../engine/bare-choice';
import type { Live, VerbAsk, VerbFault } from '../plug/contract';

export type Answer = Promise<Result<unknown, VerbFault>>;
export const unusable = (say: string): Result<never, VerbFault> => failed({ kind: 'usage' as const, say });

// source: OURS, a frame worker that is healthy answers within a second
const HEARD_MS = 10_000;

export function liveIn({ live }: VerbAsk): Result<Live, VerbFault> {
  return live ? succeeded(live) : unusable('No open picture to ask. Start a session with: open --session NAME, then go or look');
}

export async function inquired<T>(live: Live, question: Inquiry): Promise<Result<T, VerbFault>> {
  let told: unknown, done = false, fault: unknown;
  void live.inquire(question).then(value => { told = value; done = true; }, why => { fault = why; done = true; });
  for (const deadline = AbortSignal.timeout(HEARD_MS); !done && !deadline.aborted;) await live.turn();
  if (done && !fault) return succeeded(told as T);
  const why = String(fault ?? live.failure());
  return unusable(why ? `The frame worker failed: ${why.slice(0, 300)}. Next: mend that, then open again` :
    `The frame worker gave no answer in ${HEARD_MS / 1000} s. Next: stop, then passes to see what still runs`);
}
