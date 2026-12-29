import { broken } from '../../../core/result';
import type { UniverseAsked } from '../../../universe/address/faces';
import { plugs } from '../../plug/cards';
import { facesFor } from '../../plug/faces';

export function systemFaces(universe: UniverseAsked) {
  const card = plugs.find(plug => plug.id === 'star-systems');
  if (!card) broken('The star systems card names its faces');
  return facesFor(plugs, universe)(card);
}
