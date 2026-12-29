import { sectionFacts } from '../../engine/simulate/matter/sections';
import { SUBSTANCES } from '../../core/physics/matter/substances/index';
import { NONE } from '../../core/physics/matter/types';
import { succeeded } from '../../core/result';
import { FAMILIES } from '../../engine/simulate/matter/families/index';
import { solidOf } from '../../engine/simulate/matter/surface/solid';
import { WHOLE_UNIVERSE } from '../../universe/address/place-key';
import type { VerbAsk } from '../plug/contract';

export async function recipeOf(name: string, { take, address, moment }: VerbAsk) {
  const face = await take('substances');
  if (!face.ok) return face;
  const catalogue = await face.value.of({ address: address ?? WHOLE_UNIVERSE, moment });
  if (!catalogue.ok) return catalogue;
  const found = catalogue.value.material(name);
  if (!found.ok) return found;
  const recipe = found.value;
  return succeeded({
    name, missingEdits: catalogue.value.missingEdits, family: FAMILIES[recipe.family]!.id, recipe, sound: solidOf(recipe),
    sections: sectionFacts(recipe),
    substances: recipe.sub.map(row => row === NONE ? null : SUBSTANCES[row]!.id),
    film: recipe.film === NONE ? null : SUBSTANCES[recipe.film]!.id,
  });
}
