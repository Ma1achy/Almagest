import { universeFrame } from '../../core/frames';
import type { Opening } from '../../engine/bare-choice';
import { isUniverse, USUAL_UNIVERSE } from '../../names/universe';
import { keyOf, NOW, openCatalogue, placeOf, type Sky } from '../../universe/catalogue';
import { HOME } from '../../universe/home';
import { LEAST } from '../../universe/hosts';
import type { Address, FarEntries, LatticeCell } from '../../universe/interface';
import { TODAY } from '../../universe/now';
import { firstGalaxy } from '../first-galaxy';
import { webCentreMpc } from '../flight-web';
import { galaxyIn } from '../galaxy-frame';
import { addressOf } from '../galaxy-scene';

export interface Destination { at: string | null; seed: number }

// source: a galaxy like ours has its satellites within its halo's 0.2 Mpc and the next group beyond half a Mpc
const FIRST_MPC = .5;

async function begins(sky: Sky, seed: number): Promise<Address> {
  return seed === USUAL_UNIVERSE ? HOME : firstGalaxy('spiral', TODAY, wish => sky.pick(wish, placeOf(webCentreMpc)), () => false);
}

export async function openAddress({ at, seed }: Destination) {
  const start = performance.now();
  if (!isUniverse(seed)) throw Error('Enter a universe seed');
  const named = at === null ? undefined : addressOf(at), sky = openCatalogue({ seed }), address = named ?? await begins(sky, seed);
  const root = universeFrame(), { record, params, frame } = galaxyIn(sky, root, address), near: { key: LatticeCell; rows: FarEntries }[] = [];
  sky.around(record.place, FIRST_MPC, NOW, LEAST[2], (key, rows) => { near.push({ key, rows }); });
  const opened: Opening = { address: keyOf(address), params, frames: { scene: frame, known: [frame] }, catalogueMs: { record: performance.now() - start } };
  return { opened, sky, root, near };
}
