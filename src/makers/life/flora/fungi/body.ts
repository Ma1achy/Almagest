import * as det from '../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../core/result';
import { meshOf, partsOf, type FungiPart } from '../fungi';
import { fungusKind } from './records';

export interface BodyAsked { readonly kind: string; readonly seed: number; readonly age: number; readonly fine?: number }
export type BodyFault =
  | { readonly kind: 'no-such-fungus'; readonly name: string }
  | { readonly kind: 'outside-range'; readonly what: 'seed' | 'age' | 'fine'; readonly got: number };
export interface FungusBody { readonly words: string; readonly parts: readonly (FungiPart & { readonly part: number })[] }

// source: a seed crosses into the maker as a 32 bit float, exact up to here
export const SEEDS = det.whole(2, 24);
// source: makers/life/flora/fungi/src/scenes.rs, "study": the floor is the first mesh, the body the next
const FLOOR_MESH = 0;

export function fungusBody({ kind, seed, age, fine = 0.3 }: BodyAsked): Result<FungusBody, BodyFault> {
  if (!fungusKind(kind)) return failed({ kind: 'no-such-fungus', name: kind });
  if (!Number.isInteger(seed) || seed < 0 || seed >= SEEDS) return failed({ kind: 'outside-range', what: 'seed', got: seed });
  if (!(age >= 0 && age <= 1)) return failed({ kind: 'outside-range', what: 'age', got: age });
  if (!(fine > 0 && fine <= 4)) return failed({ kind: 'outside-range', what: 'fine', got: fine });
  const words = `study kind=${kind} seed=${seed} age=${age} fine=${fine}`;
  return succeeded({ words, parts: partsOf(words).map((p, part) => ({ ...p, part })).filter(p => p.mesh !== FLOOR_MESH) });
}

export const bodyMesh = (body: FungusBody, part: number, level: number): ReturnType<typeof meshOf> => meshOf(body.words, part, level);
