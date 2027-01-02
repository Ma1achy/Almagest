import { BoundedMap } from '../core/memory/cache';
import { cosmologyOf, defaultCosmology } from '../core/physics/cosmology';
import { today } from '../core/physics/cosmology/numbers';
import { COSMIC_KEYS, cosmicNumbersOf, type Common } from './common';

export type Cosmology = ReturnType<typeof cosmologyOf>;
const cosmologies = new BoundedMap<string, Cosmology>(8);

// source: OURS, the whole law of a universe stands apart from its settings, for the page needs it no sooner than after the first picture
export function cosmologyIn(how: Common): Cosmology {
  const numbers = cosmicNumbersOf(how);
  if (numbers === today) return defaultCosmology();
  const key = COSMIC_KEYS.map(k => numbers[k]).join(',');
  return cosmologies.getOrMake(key, () => cosmologyOf(numbers));
}
