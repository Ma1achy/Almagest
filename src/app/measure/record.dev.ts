import { attemptAsync } from '../../core/result';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import type { PageAsk } from '../../ui/page/verbs.dev';

declare global {
  interface Window { recordWindow?(flags: Readonly<Record<string, string>>): Promise<unknown> }
}

export async function recordScreen({ request: { flags } }: PageAsk): Answer {
  if (!window.recordWindow) return unusable('For the Mac recorder, open --on screen --page bare?stamp=1');
  return attemptAsync(() => window.recordWindow!(flags), why => ({ kind: 'usage', say: String(why) } as const));
}
