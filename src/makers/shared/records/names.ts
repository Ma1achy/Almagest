import { byName, childOf } from '../../../core/random/chain';
import type { Recipe, RecordKind } from './form';

const inOrder = <T>(x: Readonly<Record<string, T>>): [string, T][] => Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1);
const hex = (seed: number): string => seed.toString(16).padStart(8, '0');

export function nameOf(kind: RecordKind, recipe: Recipe): { id: string; name: string } {
  const text = JSON.stringify([recipe.base, recipe.blended?.with, recipe.blended?.share, recipe.lent.map(l => [l.slot, l.from, l.fromSlot]), inOrder(recipe.numbers), inOrder(recipe.choices)]);
  const seed = byName(recipe.v, 'species', text), first = hex(seed);
  return { id: `${kind}~${first}${hex(childOf(seed, 'part'))}`, name: `${kind} ${first}` };
}
