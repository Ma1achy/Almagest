import { failed, succeeded, type Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import type { AsideFault } from '../../engine/render/frame/aside';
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
  const aside = live.aside && (question.of === 'late' || question.of === 'survey' || question.of === 'held') ? question : undefined;
  let told: PictureReply | Result<unknown, AsideFault> | undefined;
  const ask = () => { void (aside ? live.aside!(aside) : live.inquire(question)).then(reply => { told = reply; }, why => { told = failed({ kind: 'picture failed', say: String(why) }); }); };
  // source: OURS, the worker answers with nothing until it has chosen its first picture, so it is asked again
  const nothingYet = () => !!aside && !!told?.ok && told.value === null;
  let empty = false;
  ask();
  for (let waited = 0, last = profileMs(); (!told || nothingYet()) && waited < HEARD_MS;) {
    if (nothingYet()) { empty = true; told = undefined; ask(); }
    await live.turn();
    const now = profileMs();
    waited += Math.min(now - last, TURN_MOST_MS);
    last = now;
  }
  if (aside && told && !told.ok) return unusable(told.error.say);
  if (nothingYet() || empty && !told) return unusable('The frame worker has not chosen a picture yet');
  if (told?.ok) return succeeded(told.value as T);
  if (told) return unusable(`The frame worker failed: ${told.error.say.slice(0, 300)}. Next: mend that, then open again`);
  const faults = live.failure();
  return unusable(`The frame worker gave no answer to '${question.of}', which was asked ${aside ? 'aside' : 'with the picture'} and given up after ${HEARD_MS / 1000} s. ${faults && `The picture itself has these faults, which need not be why: ${faults.slice(0, 300)}. `}Next: stop, then passes to see what still runs`);
}
