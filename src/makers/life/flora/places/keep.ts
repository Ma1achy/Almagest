import { BoundedMap } from '../../../../core/memory/cache';

export const spell = (o: unknown): string => JSON.stringify(o, (_k, v) => typeof v === 'function' ? String(v) : v as unknown);
const held = new BoundedMap<string, unknown>(300);
export function* keeping<T>(key: string, make: () => Generator<undefined, T>): Generator<undefined, T> {
  if (held.has(key)) return held.get(key) as T;
  const v = yield* make();
  held.set(key, v);
  return v;
}
export function keep<T>(key: string, make: () => T): T {
  return held.getOrMake(key, make) as T;
}
