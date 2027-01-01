import { failed, succeeded, type Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import type { Inquiry } from '../../engine/render/frame/choice';
import type { PictureReply } from '../../engine/render/frame/questions';
import type { Live, VerbAsk, VerbFault } from '../plug/contract';

export type Answer = Promise<Result<unknown, VerbFault>>;
type Usage = Extract<VerbFault, { kind: 'usage' }>;
export const unusable = (say: string): Result<never, Usage> => failed({ kind: 'usage', say });

// source: OURS, a frame worker that is healthy answers within a second
const HEARD_MS = 10_000;
// source: OURS, a turn longer than this was work of this thread, in which no answer could be heard
const TURN_MOST_MS = 1000;

export function liveIn({ live }: VerbAsk): Result<Live, VerbFault> {
  return live ? succeeded(live) : unusable('No open picture to ask. Start a session with: open --session NAME, then go or look');
}

export async function inquired<T>(live: Pick<Live, 'inquire' | 'failure' | 'turn' | 'aside'>, question: Inquiry): Promise<Result<T, Usage>> {
  if (live.aside && (question.of === 'late' || question.of === 'survey' || question.of === 'held')) {
    const told = await live.aside(question);
    if (!told.ok) return unusable(told.error.say);
    return told.value === null ? unusable('The frame worker has not chosen a picture yet') : succeeded(told.value as T);
  }
  let told: PictureReply | undefined;
  void live.inquire(question).then(reply => { told = reply; }, why => { told = failed({ kind: 'picture failed', say: String(why) }); });
  for (let waited = 0, last = profileMs(); !told && waited < HEARD_MS;) {
    await live.turn();
    const now = profileMs();
    waited += Math.min(now - last, TURN_MOST_MS);
    last = now;
  }
  if (told?.ok) return succeeded(told.value as T);
  if (told) return unusable(`The frame worker failed: ${told.error.say.slice(0, 300)}. Next: mend that, then open again`);
  const standing = live.failure();
  return unusable(`The frame worker gave no answer in ${HEARD_MS / 1000} s. Why is not known. Next: stop, then passes to see what still runs` +
    (standing ? `. The picture has these faults, which need not be the reason: ${standing.slice(0, 300)}` : ''));
}
