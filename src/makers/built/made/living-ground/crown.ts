import type { Place, Species } from '../../../life/flora/growth/grow';
import type { Kit } from '../../../life/flora/growth/tree';
import { keep, spell } from '../../../life/flora/places/keep';
import { grown } from '../../../life/flora/places/place';
import { volume } from './levels';

export function crown(kit: Kit, species: Species, place: Place, cells: number) {
  const { look } = kit;
  const bare = species.evergreen ? 0 : look.bare ?? 0;
  const key = 'vol4' + spell(species) + spell(place) + cells + '/' + bare + '/' + spell(look);
  const shape = keep(key, () => volume(kit, { obj: 0, K: grown(species, place), tris: 0, shoots: 0 }, cells, bare));
  return { ...shape, leaf: kit.leaf, wood: kit.plain };
}
