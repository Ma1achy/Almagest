// A star of a galaxy nobody is in, by its address: what makes that galaxy's star field is large, so it has a worker of its own, begun with the first such question (search/worker.ts).
import type { StarAt } from '../names/where';
import type { StarPlace } from '../universe/address';
import type { Common } from '../universe/common';
import { openCatalogue } from '../universe/catalogue';
import type { Address } from '../universe/interface';
import { FarStars } from './far';

export interface AskFar { universe: number; /** What it has beside its seed. */ how: Common; galaxy: Address; star: StarPlace }
let stars: { of: string; far: FarStars } | null = null;
const here = globalThis as unknown as { postMessage(m: StarAt | null): void; onmessage: ((e: { data: AskFar }) => void) | null };
here.onmessage = ({ data: { universe, how, galaxy, star } }) => {
  const of = universe + JSON.stringify(how);
  if (stars?.of !== of) stars = { of, far: new FarStars(openCatalogue({ seed: universe }), universe, how) };
  try { here.postMessage(stars.far.star(galaxy, star)); } catch (e) { console.error(e); here.postMessage(null); }
};
