import { firstClimate, firstForm, type GlobeForm } from '../../../../../makers/land/planet-sites/living/globe';
import { world, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { samplePatch } from '../ground/patch';
import { sitePatch } from './site';
import { siteGridOnly, siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { coarseOf, isLandform } from '../../../../../makers/land/terrain/landforms/place';
import { fieldsOf, isSlow } from '../../../../../makers/land/terrain/landforms/sites';
import type { SolvedPlace } from '../../requests';
import { SIDE } from '../ground/under';

export const FACES = [0, 1, 2, 3, 4, 5] as const;
export const root = (face: number) => ({ ball: 0, face, level: 0, i: 0, j: 0 });

/** The same land in the form its maker can give at once, where the whole of it takes seconds or minutes to solve. */
export function coarseLand(land: Land): Land | undefined {
  const design = siteOf(land.made);
  if (!design || !isLandform(design.site) || !isSlow(design.site)) return undefined;
  const made = { ...design, site: coarseOf(design.site) };
  return { ...land, made: typeof land.made === 'object' && 'kind' in land.made ? { ...land.made as object, kind: made } as unknown as Land['made'] : made };
}
export const solve = ({ land }: FirstAsk): SolvedPlace => ({ fields: fieldsOf(siteOf(land.made)!.site) });
export interface FirstAsk { land: Land; radiusM: number }

export function firstGround({ land, radiusM }: FirstAsk) {
  if (siteGridOnly(land)) {
    const first = coarseLand(land), surface = world(first ?? land, radiusM);
    return { map: undefined, coarse: !!first, pages: FACES.map(face => sitePatch(surface, root(face), SIDE)) };
  }
  const map = firstForm(land.planet!, radiusM);
  const surface = world(land, radiusM, map);
  return { map, coarse: false, pages: FACES.map(face => samplePatch(surface, root(face), SIDE)) };
}

export function season({ land, radiusM, form }: FirstAsk & { form: GlobeForm }) {
  return firstClimate(land.planet!, radiusM, form);
}
