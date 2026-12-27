import { universeFrame, type Frame } from '../core/frames';
import { isComposed } from '../makers/galaxy/scene/galaxy-spec';
import { StarField } from '../search/far';
import { galaxySeed } from '../universe/address';
import type { Sky } from '../universe/catalogue';
import type { Place, Wish } from '../universe/interface';
import { insideWeb } from './flight-web';
import { galaxyIn } from './galaxy-frame';

function galaxy(sky: Sky, root: Frame, near: Place, kinds: Wish['kinds']) {
  const candidates = sky.search({ kinds, satellite: false, merging: false, reach: 32, logStars: [10, Infinity] }, near, 8);
  for (const address of candidates) {
    const { record, params, frame } = galaxyIn(sky, root, address);
    if (!insideWeb(record) || isComposed(params)) continue;
    return { record, frame, params };
  }
  throw Error('A ' + kinds?.join(' or ') + ' with its own stars is not in yet');
}
export type FlightGalaxy = ReturnType<typeof galaxy>;

export const starsOf = (sky: Sky, { record, params }: FlightGalaxy) => new StarField(params, galaxySeed(sky.web.seed, record.address));

export function flightGalaxies(sky: Sky, near: Place) {
  const root = universeFrame();
  const first = galaxy(sky, root, near, ['elliptical', 'lenticular']);
  const disc = galaxy(sky, root, first.record.place, ['spiral', 'barred spiral']);
  return { root, first, disc };
}
