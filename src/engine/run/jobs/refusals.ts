import { sayFault, type AnswerFault } from '../../../universe/address/faces';

export interface Refusal { readonly maker: string; readonly key: string; readonly kind: string; readonly why: string; readonly times: number; readonly atMs: number }

// source: OURS, as many as a page of ground can lack at once and still be read
const KEPT = 256;

type Refused = { readonly ok: false; readonly error?: { readonly kind?: string } };
const refusedIn = (made: object): Refused | undefined => {
  const answer = 'result' in made && made.result && typeof made.result === 'object' ? made.result : made;
  return 'ok' in answer && answer.ok === false ? answer as Refused : undefined;
};

export class Refusals {
  private readonly all = new Map<string, Refusal>();
  dropped = 0;

  add(maker: string, key: string, kind: string, why: string, atMs: number) {
    const times = (this.all.get(key)?.times ?? 0) + 1;
    this.all.delete(key);
    this.all.set(key, { maker, key, kind, why: why.split('\n', 1)[0]!, times, atMs });
    if (this.all.size <= KEPT) return;
    this.all.delete(this.all.keys().next().value!);
    this.dropped++;
  }

  answered(maker: string, key: string, made: object, atMs: number) {
    const refused = refusedIn(made);
    if (!refused) { this.all.delete(key); return; }
    const kind = refused.error?.kind ?? 'refused';
    this.add(maker, key, kind, refused.error ? sayFault(refused.error as AnswerFault) : 'no reason given', atMs);
  }

  clear() { this.all.clear(); this.dropped = 0; }
  get list(): readonly Refusal[] { return [...this.all.values()]; }
}
