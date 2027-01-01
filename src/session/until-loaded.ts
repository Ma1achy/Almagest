import { attemptAsync } from '../core/result';
import { noteFault, resolveFault } from '../core/workers/spawn';
import { Setbacks } from '../engine/run/jobs/setbacks';

export async function untilLoaded<T>(what: string, load: () => Promise<T>): Promise<T> {
  const setbacks = new Setbacks();
  for (;;) {
    const result = await attemptAsync(load, cause => ({ kind: 'load', what, cause } as const));
    if (result.ok) {
      resolveFault(`${what} did not load`);
      return result.value;
    }
    const reason = String(result.error.cause);
    noteFault(`${what} did not load`, reason);
    await new Promise<void>(due => setbacks.add(what, reason, due));
  }
}
