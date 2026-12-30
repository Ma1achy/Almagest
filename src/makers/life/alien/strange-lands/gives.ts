import type { Answer, Face, PlaceAsked } from '../../../../universe/address/faces';
import { succeeded } from '../../../../core/result';
import { byName } from '../../../../core/random/chain';
import { formsOf, type Grown } from './forms';
import { strangeWorld, USUAL_RECIPE, type Recipe, type StrangeWorld } from './record';

export interface StrangeLands {
  readonly world: StrangeWorld;
  readonly forms: readonly Grown[];
  /** What the land needs of others to be seen, by name of what they give. */
  readonly needs: readonly string[];
}

const needsOf = (w: StrangeWorld, forms: readonly Grown[]): readonly string[] => {
  const grown = new Set(forms.filter(f => f.grows).map(f => f.form));
  return ['ground', 'air', ...w.liquid ? ['water'] : [], ...grown.has('glow') ? ['lamps', 'mist'] : [], ...grown.has('sky-giant') ? ['giant in the sky'] : []];
};

export function strangeLandsOf(seed: number, recipe: Recipe = USUAL_RECIPE): StrangeLands {
  const world = strangeWorld(seed, recipe), forms = formsOf(world);
  return { world, forms, needs: needsOf(world, forms) };
}

/** The face: the same universe seed, address and recipe answer alike at every date. */
export const strangeLandsFace = (universeSeed: number, recipe: Recipe = USUAL_RECIPE): Face<StrangeLands> => ({
  of: (asked: PlaceAsked): Promise<Answer<StrangeLands>> =>
    Promise.resolve(succeeded(strangeLandsOf(byName(universeSeed, 'place', String(asked.address)), recipe))),
});

declare module '../../../../universe/address/faces' {
  interface Faces { readonly 'strange-lands': Face<StrangeLands> }
}
