import type { Charter } from '../../../../../makers/land/planet-sites/living/globe';
import { world, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { Patch } from '../ground/patch';
import { sitePatch } from './site';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { coarseOf, isLandform } from '../../../../../makers/land/terrain/landforms/place';
import { fieldsOf, isSlow } from '../../../../../makers/land/terrain/landforms/sites';
import type { SolvedPlace } from '../../requests';
import { SIDE } from '../ground/under';

export const FACES = [0, 1, 2, 3, 4, 5] as const;
export const root = (face: number) => ({ ball: 0, face, level: 0, i: 0, j: 0 });

export function coarseLand(land: Land): Land | undefined {
  const design = siteOf(land.made);
  if (!design || !isLandform(design.site) || !isSlow(design.site)) return undefined;
  return { ...land, made: { ...design, site: coarseOf(design.site) } };
}
export const solve = ({ land }: FirstAsk): SolvedPlace => ({ fields: fieldsOf(siteOf(land.made)!.site) });
export interface FirstAsk { land: Land; radiusM: number }

export interface FirstGround { readonly map?: Charter; readonly coarse: boolean; readonly pages: readonly Patch[] }

export function firstGround({ land, radiusM }: FirstAsk): FirstGround {
  const first = coarseLand(land), surface = world(first ?? land, radiusM);
  return { coarse: !!first, pages: FACES.map(face => sitePatch(surface, root(face), SIDE)) };
}
