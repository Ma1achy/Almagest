import type { Found, Held, Look } from '../../universe/catalogue/light/found';
import type { FarEntries, Vec3 } from '../../universe/interface';
import type { Seen } from '../../universe/sky/index';

interface Answer {
  eye: Vec3;
  parts: FarEntries[];
  change?: (s: Seen) => Seen;
  source?: Held['source'];
  stop?: AbortSignal;
  limit?: { capacity: number; look: Look; view: Look };
}

export function* publish(store: Found, answer: Answer, ready: (cut: number | undefined, fresh: number) => void) {
  const { eye, parts, source = 'survey', change, stop, limit } = answer;
  if (stop?.aborted) return;
  const next = store.fork();
  let fresh = 0;
  for (const part of parts) {
    for (let i = 0; i < part.count; i += 8) {
      if (stop?.aborted) return;
      fresh += next.insert(part, eye, change, source, i, Math.min(i + 8, part.count));
      yield;
    }
  }
  let cut: number | undefined;
  if (limit && next.size > limit.capacity) {
    const { capacity, look, view } = limit;
    for (const retain of [false, true]) {
      if (next.size <= capacity) break;
      const work = next.reduce(capacity, [retain ? view : look], retain);
      while (!stop?.aborted) {
        const step = work.next();
        if (step.done) {
          if (retain) cut = step.value;
          break;
        }
        yield;
      }
    }
  }
  if (stop?.aborted) return;
  if (next.version) store.publish(next);
  ready(cut, fresh);
}
