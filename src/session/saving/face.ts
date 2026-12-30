import type { Changes } from '../../names/change/gives';
import { UniverseChanges } from '../../names/change/updates';
import type { Face, UniverseAsked } from '../../universe/address/faces';
import { plugs } from '../plug/cards';
import { savingFace } from './registry';

export async function seededChangesFace(universe: UniverseAsked): Promise<Face<Changes>> {
  return savingFace(new UniverseChanges({ seed: universe.seed, recipe: universe.how }), plugs);
}
