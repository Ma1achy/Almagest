import { broken } from '../../../../core/result';
import type { Family } from '../../../../core/physics/matter/types';
import { plain } from './plain';
import { grains } from './grains';
import { crystal, ice, layered } from './rock';
import { courses, sawn } from './laid';
import { coat, leaf, metal } from './skins';

export const FAMILIES: readonly Family[] = [plain, grains, crystal, layered, ice, courses, sawn, coat, metal, leaf];
export function family(id: string): number {
  const i = FAMILIES.findIndex(f => f.id === id);
  if (i < 0) broken(`No family '${id}'`);
  return i;
}
