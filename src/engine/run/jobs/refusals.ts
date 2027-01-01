import { putBounded } from '../../../core/memory/cache';
import { asAnswerFault, sayFault } from '../../../universe/address/faces';

export interface Refusal { readonly maker: string; readonly key: string; readonly kind: string; readonly why: string; readonly times: number; readonly atMs: number }

// source: OURS, as many as a page of ground can lack at once and still be read
const KEPT = 256;

function faultReason(error: object, kind: string): string {
  const answer = asAnswerFault(error);
  if (answer) return sayFault(answer);
  if ('message' in error && typeof error.message === 'string') return error.message;
  if ('say' in error && typeof error.say === 'string') return error.say;
  if ('why' in error && typeof error.why === 'string') return error.why;
  return kind;
}

function refusedError(made: object): { kind: string; why: string } | undefined {
  const answer = 'result' in made && made.result && typeof made.result === 'object' ? made.result : made;
  if (!('ok' in answer) || answer.ok !== false) return undefined;
  if (!('error' in answer) || !answer.error || typeof answer.error !== 'object') return { kind: 'refused', why: 'no reason given' };
  const kind = 'kind' in answer.error && typeof answer.error.kind === 'string' ? answer.error.kind : 'refused';
  return { kind, why: faultReason(answer.error, kind) };
}

export class Refusals {
  private readonly all = new Map<string, Refusal>();
  dropped = 0;

  add(maker: string, key: string, kind: string, why: string, atMs: number) {
    const times = (this.all.get(key)?.times ?? 0) + 1;
    if (times === 1 && this.all.size === KEPT) this.dropped++;
    putBounded(this.all, key, { maker, key, kind, why: why.split('\n', 1)[0]!, times, atMs }, KEPT);
  }

  answered(maker: string, key: string, made: object, atMs: number) {
    const refused = refusedError(made);
    if (!refused) { this.all.delete(key); return; }
    this.add(maker, key, refused.kind, refused.why, atMs);
  }

  clear() { this.all.clear(); this.dropped = 0; }
  get list(): readonly Refusal[] { return [...this.all.values()]; }
}
