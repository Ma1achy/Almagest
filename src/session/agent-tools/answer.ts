import { failed, succeeded, type Result } from '../../core/result';
import type { Inquiry } from '../../engine/render/frame/choice';
import type { PictureReply } from '../../engine/render/frame/questions';
import type { Live, VerbAsk, VerbFault } from '../plug/contract';

export type Answer = Promise<Result<unknown, VerbFault>>;
type Usage = Extract<VerbFault, { kind: 'usage' }>;
export const unusable = (say: string): Result<never, Usage> => failed({ kind: 'usage', say });

// source: OURS, a frame worker that is healthy answers within a second
const HEARD_MS = 10_000;

export function liveIn({ live }: VerbAsk): Result<Live, VerbFault> {
  return live ? succeeded(live) : unusable('No open picture to ask. Start a session with: open --session NAME, then go or look');
}

export async function inquired<T>(live: Pick<Live, 'inquire' | 'failure' | 'turn'>, question: Inquiry): Promise<Result<T, Usage>> {
  let told: PictureReply | undefined;
  void live.inquire(question).then(reply => { told = reply; }, why => { told = failed({ kind: 'picture failed', say: String(why) }); });
  for (const deadline = AbortSignal.timeout(HEARD_MS); !told && !deadline.aborted;) await live.turn();
  if (told?.ok) return succeeded(told.value as T);
  const why = told?.error.say ?? live.failure();
  return unusable(why ? `The frame worker failed: ${why.slice(0, 300)}. Next: mend that, then open again` :
    `The frame worker gave no answer in ${HEARD_MS / 1000} s. Next: stop, then passes to see what still runs`);
}
