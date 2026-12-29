import type { GalaxyAt } from '../../universe/address/index';
import { isAddress, type StarAt, type Vector3 } from '../../names/place/where';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { StarPlace } from '../../universe/address';
import type { Now } from '../../universe/time/now';
import { type Common } from '../../universe/common';
import { galaxiesOf } from '../../universe/census/causes';
import { openCatalogue } from '../../universe/catalogue';
import { FarStars } from './far';

export interface AskFar {
  universe: number;
  how: Common;
  now?: Now;
  galaxy: GalaxyAt;
  star?: StarPlace;
  ring?: { at: Vector3; k: number; params?: ProceduralGalaxyParams };
}
let stars: { of: string; far: FarStars } | null = null;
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
  here.onmessage = ({ data: { universe, how, now, galaxy, star, ring } }) => {
    const of = JSON.stringify([universe, how, now?.eta]);
    if (stars?.of !== of) {
      stars = { of, far: new FarStars(openCatalogue({ seed: universe, causes: galaxiesOf(how) }), universe, how, now) };
    }
    try {
      const reply = ring
        ? stars.far.ring(galaxy, ring.at, ring.k, ring.params)
        : star && isAddress(galaxy) ? stars.far.star(galaxy, star) : null;
      here.postMessage(reply);
    } catch (e) {
      console.error(e);
      here.postMessage(null);
    }
  };
}
