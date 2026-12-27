// A star of a galaxy nobody is in, by its address: what makes that galaxy's star field is large, so it has a worker of its own, begun with the first such question (search/worker.ts).
import { isAddress, type GalaxyAt, type StarAt, type V3 } from '../names/place/where';
import type { ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { StarPlace } from '../universe/address';
import type { Now } from '../universe/time/now';
import { galaxiesOf, type Common } from '../universe/common';
import { openCatalogue } from '../universe/catalogue';
import { FarStars } from './far';

/** One star by its address, or a ring of them round a place (`FarStars.ring`). */
export interface AskFar { universe: number; /** What it has beside its seed. */ how: Common; now?: Now; galaxy: GalaxyAt; star?: StarPlace; ring?: { at: V3; k: number; params?: ProceduralGalaxyParams } }
let stars: { of: string; far: FarStars } | null = null;
const here = globalThis as unknown as { postMessage(m: StarAt | StarAt[] | null): void; onmessage: ((e: { data: AskFar }) => void) | null };
here.onmessage = ({ data: { universe, how, now, galaxy, star, ring } }) => {
  const of = JSON.stringify([universe, how, now?.eta]);
  if (stars?.of !== of) stars = { of, far: new FarStars(openCatalogue({ seed: universe, causes: galaxiesOf(how) }), universe, how, now) };
  try { here.postMessage(ring ? stars.far.ring(galaxy, ring.at, ring.k, ring.params) : star && isAddress(galaxy) ? stars.far.star(galaxy, star) : null); } catch (e) { console.error(e); here.postMessage(null); }
};
