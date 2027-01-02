import { BoundedMap } from '../../../core/memory/cache';
import { keyOf, type Globe, type SettledCharter } from '../../../makers/land/planet-sites/living/globe';
import type { Planet } from '../../../makers/land/planet-sites/living/record';

export type PlaceTerrain = SettledCharter | Globe;

// source: living/ground/relief.ts holds two globe maps per hand.
const surfaces = new BoundedMap<string, PlaceTerrain>(2);
export const placeTerrain = (planet: Planet, radiusM: number) => surfaces.get(keyOf(planet, radiusM));

export function holdPlaceTerrain(planet: Planet, radiusM: number, terrain: PlaceTerrain): boolean {
  const key = keyOf(planet, radiusM), previous = surfaces.get(key);
  if (previous === terrain || previous && !('seasonal' in terrain)) return false;
  surfaces.set(key, terrain);
  return true;
}
