/** Every family there is. A material row holds a family's place in this list: add at the end, never reorder. */
import type { Family } from '../../../core/matter-types';
import { plain } from './plain';
import { grains } from './grains';
import { crystal, ice, layered } from './rock';
import { courses, sawn } from './laid';
import { coat, leaf, metal } from './skins';

export const FAMILIES: readonly Family[] = [plain, grains, crystal, layered, ice, courses, sawn, coat, metal, leaf];
export function family(id: string): number {
  const i = FAMILIES.findIndex(f => f.id === id);
  if (i < 0) throw new Error(`No family '${id}'`);
  return i;
}
