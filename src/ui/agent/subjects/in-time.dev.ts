import { failed, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import { deadlineAction } from '../../../core/workers/deadline-action';
import { heard } from '../../../core/workers/spawn';
import { asksHere, type Asks } from '../../../engine/run/fields/asks';
import type { VerbFault } from '../../../session/plug/contract';

// source: OURS, whoever asks waits two minutes at most, and the words of a late question must still reach them
export const ANSWER_S = 100;
const MOST_TOLD = 6;

export function unanswered(asks: readonly Asks[] = asksHere()): string[] {
  return asks.filter(({ asked, answered, refused }) => asked > answered + Object.values(refused).reduce((sum, count) => sum + count, 0))
    .map(({ asker, face, address }) => `${asker} for ${face}${address ? ' at ' + address : ''}`);
}

export async function inTime(name: string, answering: Promise<Result<unknown, VerbFault>>, withinS = ANSWER_S, late: () => void = () => {}): Promise<Result<unknown, VerbFault>> {
  const limit = deadlineAction(profileMs), over = new Promise<undefined>(resolve => { limit.at(profileMs() + withinS * 1000, () => { resolve(undefined); }); });
  const told = await Promise.race([answering, over]).finally(limit.cancel);
  if (told) return told;
  const waits = unanswered();
  late();
  heard(answering, `The late answer to ${name}`);
  const more = waits.length > MOST_TOLD ? ` and ${waits.length - MOST_TOLD} more` : '';
  return failed({ kind: 'usage', say: `No answer to ${name} in ${withinS} s. ${waits.length ? 'These wait: ' + waits.slice(0, MOST_TOLD).join(', ') + more : 'It is still worked out, and no other system is asked'}. What is made meanwhile is kept: ask again, or give a longer --within` });
}
