import { failed, succeeded, type Result } from '../result';

export interface Resting { readonly bytes: number; readonly rank?: number; readonly wanted: number }
export interface NoRoom { readonly kind: 'no-room'; readonly neededBytes: number; readonly foundBytes: number }

// source: OURS, what nothing wants rests until its room is needed; then the lowest rank goes, and in it the longest unwanted
export function giveUp<T extends Resting>(resting: Iterable<T>, neededBytes: number): Result<T[], NoRoom> {
  const out: T[] = [];
  let foundBytes = 0;
  if (neededBytes > 0) for (const thing of [...resting].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.wanted - b.wanted)) {
    out.push(thing);
    foundBytes += thing.bytes;
    if (foundBytes >= neededBytes) return succeeded(out);
  }
  return neededBytes > 0 ? failed({ kind: 'no-room', neededBytes, foundBytes }) : succeeded(out);
}
