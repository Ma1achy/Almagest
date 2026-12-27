import { universeFrame } from '../../core/camera/frames';
import type { Opening } from '../../engine/frame/choice';
import { isUniverse, USUAL_UNIVERSE } from '../../names/universe';
import { keyOf, openCatalogue, placeOf, webTileOf, type Sky } from '../../universe/catalogue';
import { HOME } from '../../universe/address/home';
import type { Common } from '../../universe/common';
import type { Address } from '../../universe/interface';
import { TODAY } from '../../universe/time/now';
import { firstGalaxy } from '../galaxy/start';
import { webCentreMpc } from '../flight/web';
import { galaxyIn } from '../galaxy/frame';
import { addressOf } from '../galaxy/scene';

export interface Destination { at: string | null; seed: number; how?: Common }

async function begins(sky: Sky, seed: number): Promise<Address> {
  return seed === USUAL_UNIVERSE ? HOME : firstGalaxy('spiral', TODAY, wish => sky.pick(wish, placeOf(webCentreMpc)), () => false);
}

export async function openAddress({ at, seed }: Destination) {
  const start = performance.now();
  if (!isUniverse(seed)) throw Error('Enter a universe seed');
  const named = at === null ? undefined : addressOf(at), sky = openCatalogue({ seed }), address = named ?? await begins(sky, seed);
  const root = universeFrame(), { record, params, frame } = galaxyIn(sky, root, address);
  const key = webTileOf(address, record.galaxy.halo), near = { key, rows: sky.tileRows(key) };
  const opened: Opening = { address: keyOf(address), params, frames: { scene: frame, known: [frame] }, catalogueMs: { record: performance.now() - start } };
  return { opened, sky, root, near };
}
