import { byName } from '../../../core/random/chain';
import { PLACE_KINDS } from './kinds';
import { solvePlace, type Verdict } from './solver';

export interface Seeded { readonly kind: string; readonly seed: number; readonly verdict: Verdict }

export function seededPlaces(seed: number, count: number, imagined = false): Seeded[] {
  return Array.from({ length: count }, (_, i) => {
    const made = PLACE_KINDS[i % PLACE_KINDS.length]!, at = byName(seed, 'land', `elsewhere:${i}`);
    return { kind: made.kind, seed: at, verdict: solvePlace(made.made(at), at, imagined) };
  });
}
