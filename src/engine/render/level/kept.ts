import { attemptAsync, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from './open-world';

export interface Kept<T> {
  of(address: string): T;
  readonly late: Set<string>;
  make<V>(what: string, job: () => Promise<Result<V, { readonly kind: string; readonly message: string }>>, done: (value: V) => void): void;
}

export function keptWorld<T>(host: Pick<WorldHost, 'wake'>, roots: readonly string[], fresh: () => T, levels: (kept: Kept<T>) => OpenWorld['levels']): OpenWorld {
  const held = new Map<string, { readonly own: T; seen: boolean }>(), late = new Set<string>(), faults = new Set<string>();
  let changed = false;
  return {
    roots,
    begin() { changed = false; late.clear(); for (const [address, one] of held) { if (!one.seen) held.delete(address); one.seen = false; } },
    news: () => changed,
    get late() { return [...late]; },
    get faults() { return [...faults]; },
    levels: levels({
      late,
      of(address) {
        let one = held.get(address);
        if (!one) held.set(address, one = { own: fresh(), seen: true });
        one.seen = true;
        return one.own;
      },
      make(what, job, done) {
        heard(attemptAsync(job, cause => ({ kind: 'not-made', message: String(cause) })).then(found => {
          const answer = found.ok ? found.value : found;
          if (answer.ok) done(answer.value); else faults.add(what + ': ' + answer.error.message);
          changed = true;
          host.wake();
        }), what);
      },
    }),
  };
}
