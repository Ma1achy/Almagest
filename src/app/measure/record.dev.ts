import { attemptAsync } from '../../core/result';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import type { VerbAsk } from '../../session/plug/contract';

declare global {
  interface Window { recordWindow?(flags: Readonly<Record<string, string>>): Promise<unknown> }
}

export async function recordScreen({ flags }: VerbAsk): Answer {
  if (!window.recordWindow) return unusable('For the Mac recorder, open --on screen --page bare?stamp=1');
  return attemptAsync(() => window.recordWindow!(flags), why => ({ kind: 'usage', say: String(why) } as const));
}
