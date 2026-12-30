import { firstClimate, firstForm, type GlobeForm } from '../../../../../makers/land/planet-sites/living/globe';
import { world, type Land } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { samplePatch } from '../ground/patch';
import { sitePatch } from './site';
import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import { SIDE } from '../ground/under';

export const FACES = [0, 1, 2, 3, 4, 5] as const;
export const root = (face: number) => ({ ball: 0, face, level: 0, i: 0, j: 0 });
export interface FirstAsk { land: Land; radiusM: number }

export function firstGround({ land, radiusM }: FirstAsk) {
  if (siteGridOnly(land)) {
    const surface = world(land, radiusM);
    return { map: undefined, pages: FACES.map(face => sitePatch(surface, root(face), SIDE)) };
  }
  const map = firstForm(land.planet!, radiusM);
  const surface = world(land, radiusM, map);
  return { map, pages: FACES.map(face => samplePatch(surface, root(face), SIDE)) };
}

export function season({ land, radiusM, form }: FirstAsk & { form: GlobeForm }) {
  return firstClimate(land.planet!, radiusM, form);
}
