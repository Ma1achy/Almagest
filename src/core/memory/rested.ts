import { giveUp } from './room';

export interface RestedRoom<V, K = string> {
  readonly most: number;
  readonly sizeOf?: (value: V, key: K) => number;
  readonly drop?: (value: V, key: K) => void;
}

// source: OURS, the eye turns away and back: what no frame asked for rests, and only the room that resting things take sends the longest rested away
export function rest<V extends { used: boolean }, K = string>(held: Map<K, V>, { most, sizeOf = () => 1, drop }: RestedRoom<V, K>): void {
  const rested: { readonly key: K; readonly value: V; readonly bytes: number; readonly wanted: number }[] = [];
  let taken = 0;
  for (const [key, value] of [...held]) {
    if (value.used) {
      value.used = false;
      held.delete(key);
      held.set(key, value);
      continue;
    }
    const bytes = sizeOf(value, key);
    taken += bytes;
    rested.push({ key, value, bytes, wanted: rested.length });
  }
  const gone = giveUp(rested, taken - most);
  for (const { key, value } of gone.ok ? gone.value : rested) {
    held.delete(key);
    drop?.(value, key);
  }
}
