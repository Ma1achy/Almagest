import { broken } from '../../../core/result';
import type { UniverseAsked } from '../../../universe/address/faces';
import { plugs } from '../../plug/cards';
import { facesFor } from '../../plug/faces';

export function facesOfCard(id: string, universe: UniverseAsked) {
  const card = plugs.find(plug => plug.id === id);
  if (!card) broken(`The card ${id} names its faces`);
  return facesFor(plugs, universe)(card);
}

export const systemFaces = (universe: UniverseAsked) => facesOfCard('star-systems', universe);
