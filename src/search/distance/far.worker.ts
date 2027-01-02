import type { Moment } from '../../universe/time/clock';
import type { GalaxyAt } from '../../universe/address/index';
import { isAddress, type StarAt, type Vector3 } from '../../names/place/where';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { StarPlace } from '../../universe/address';
import { nowIn, type Now } from '../../universe/time/now';
import type { Common } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import { catalogueAt } from './addressed';

export interface AskFar {
  universe: number;
  how: Common;
  now?: Now;
  moment?: Moment;
  galaxy: GalaxyAt;
  star?: StarPlace;
  ring?: { at: Vector3; k: number; params?: ProceduralGalaxyParams };
}
interface FarScope {
  postMessage(m: StarAt | StarAt[] | null): void;
  onmessage: ((e: { data: AskFar }) => void) | null;
}
function isFarScope(scope: unknown): scope is FarScope {
  return typeof scope === 'object' && scope !== null && 'postMessage' in scope && typeof scope.postMessage === 'function';
}
const scope: unknown = globalThis;
if (isFarScope(scope)) {
  const here = scope;
  here.onmessage = ({ data }) => {
    const { universe, how, moment, galaxy, star, ring } = data;
    const now = moment === undefined ? data.now : nowIn(how, moment, cosmologyIn(how));
    const far = catalogueAt(universe, how, now, moment);
    const reply = ring
      ? far.ring(galaxy, ring.at, ring.k, ring.params)
      : star && isAddress(galaxy) ? far.star(galaxy, star) : null;
    here.postMessage(reply);
  };
}
