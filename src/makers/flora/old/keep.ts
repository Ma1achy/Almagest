/** The old maker kept grown things on disk (keep.ts); here a worker keeps the last few hundred itself. */
export const spell = (o: unknown): string => JSON.stringify(o, (_k, v) => typeof v === 'function' ? String(v) : v as unknown);
const held = new Map<string, unknown>(), MOST = 300;
export function* keeping<T>(key: string, make: () => Generator<undefined, T>): Generator<undefined, T> { if (held.has(key)) return held.get(key) as T; const v = yield* make(); return keep(key, () => v); }
export function keep<T>(key: string, make: () => T): T { if (held.has(key)) return held.get(key) as T; const v = make(); held.set(key, v); if (held.size > MOST) held.delete(held.keys().next().value!); return v; }
