import { childFrame, PC_PER_KPC, universeFrame, type Frame } from '../core/frames';
import { isComposed } from '../makers/galaxy/scene/galaxy-spec';
import { galaxyScale } from '../makers/galaxy/scene/units';
import { StarField } from '../search/far';
import { drawnSeed, galaxySeed } from '../universe/address';
import { keyOf, NOW, type Sky } from '../universe/catalogue';
import type { GalaxyRecord, Place, Wish } from '../universe/interface';
import { SCENE_RADIUS } from '../universe/scene-frames';
import { axesOf } from '../universe/sky';
import { insideWeb } from './flight-web';
import { galaxyScene } from './galaxy-scene';

function galaxy(sky: Sky, root: Frame, near: Place, kinds: Wish['kinds']) {
  const seed = sky.web.seed;
  const candidates = sky.search({ kinds, satellite: false, merging: false, reach: 32, logStars: [10, Infinity] }, near, 8);
  for (const address of candidates) {
    const record: GalaxyRecord = sky.recordNow(address, NOW.etaNow);
    if (!insideWeb(record)) continue;
    const params = galaxyScene(record.galaxy, drawnSeed(seed, address));
    if (isComposed(params)) continue;
    const frame = childFrame(root, { ...record.place, id: keyOf(address), kind: 'galaxy', radius: SCENE_RADIUS,
      rotation: axesOf(record.axis, record.turn).flat(), unitPc: galaxyScale(params) * PC_PER_KPC });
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
