import { hasWorkers, work } from '../../engine/run/jobs';
import { atPlace } from '../../engine/run/fields/addressed';
import { attemptAsync, failed, succeeded } from '../../core/result';
import type { StarAround, StarsNearAsk } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer, Face, PlaceAsked, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { catalogueStar } from './reading';
import { laidStar } from './known';
import { readStar } from './service';

// source: OURS, whoever wants one star and what lies about a few places has no use for the tree of a whole galaxy, which a hand of the crew opens for them
export function starAround(take: Take, { seed, how }: UniverseAsked): Face<StarAround> {
  return { async of({ address, moment }: PlaceAsked): Promise<Answer<StarAround>> {
    const parts = placeParts(address);
    if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address, what: 'a star' });
    const { galaxy, star: place } = parts.value, star = placeKey({ galaxy, star: place });
    if (hasWorkers()) {
      const found = await readStar({ seed, how, address: star, moment });
      if (!found.ok) return found;
      return succeeded({ star: catalogueStar(galaxy, found.value.unitPc, found.value.star), near: async (ask: StarsNearAsk) => {
        const reader = await attemptAsync(() => import('../../session/workers/stars'), why => ({ kind: 'not-loaded', face: 'star-around', why: String(why) } as const));
        return reader.ok ? reader.value.crewNear(work(), { seed, how, address: galaxy, moment }, ask) : reader;
      } });
    }
    const laid = laidStar({ seed, how, address: star, moment });
    if (laid && !laid.ok) return laid;
    if (laid) return succeeded({ star: catalogueStar(galaxy, laid.value.unitPc, laid.value.star), near: async ({ points, withinPc, most }: StarsNearAsk) => {
      const tree = await atPlace(take, 'star-tree', { address: galaxy, moment });
      return tree.ok ? succeeded(points.map(at => tree.value.near(at, withinPc, most))) : tree;
    } });
    const tree = await atPlace(take, 'star-tree', { address: galaxy, moment });
    if (!tree.ok) return tree;
    const { branches, near } = tree.value;
    if (!branches) return failed({ kind: 'part-not-in-yet', what: 'addressable stars of ' + galaxy });
    const found = branches.star(star);
    return found.ok ? succeeded({ star: found.value, near: async ({ points, withinPc, most }: StarsNearAsk) => succeeded(points.map(at => near(at, withinPc, most))) }) : found;
  } };
}
