/** What a universe's causes make of real stars: the systems of some of them near the place where one begins, counted, and a few of their worlds. */
import type { Sign } from './rows';
import type { StarAt } from '../names/where';
import { specOf } from '../search/find';
import { specIn, type Common } from '../universe/common';
import { makeSystem } from '../universe/systems/make';
import { lifeOn } from '../universe/lives';
import type { Body } from '../universe/systems/record';

export const STARS = 60;
export interface NearRequest { stars: StarAt[]; how: Common }
export interface Near { stars: number; imagined: number; stations: number; /** Stars that have any. */ planets: number; giants: number; seas: number; /** A few worlds, one of a star, the most living first within each. */ worlds: Sign[] }
const RANK = ['sea', 'cloud', 'giant', 'neptune', 'ice', 'rock'];
const sign = (b: Body): Sign => ({ kind: b.make === 'rock' && b.warmth > 1000 ? 'lava' : b.make as Sign['kind'], ring: !!b.ring });
/** The same stars whatever the causes, so that only what follows from them changes. Dead ones and those too crowded for a system are left out. */
export function worldsNear(stars: readonly StarAt[], how: Common, most = 24): Near {
  const out: Near = { stars: 0, imagined: 0, stations: 0, planets: 0, giants: 0, seas: 0, worlds: [] };
  for (const s of stars.filter(x => !x.dead).slice(0, STARS)) {
    const system = makeSystem(specIn(specOf(s), how)), all = system.bodies, own = all.filter(b => b.kind === 'planet'); out.stars++;
    if (!own.length) continue;
    if (how.imagined || how.peoples) {
      const lives = all.filter(b => b.make === 'sea').map(b => lifeOn(system, b, how));
      if (lives.some(x => x?.imagined)) out.imagined++;
      if (lives.some(x => x?.peoples?.includes('stations'))) out.stations++;
    }
    out.planets++; if (own.some(b => b.make === 'giant')) out.giants++; if (all.some(b => b.make === 'sea')) out.seas++;
    if (out.worlds.length < most) out.worlds.push(sign([...own].sort((a, b) => RANK.indexOf(a.make) - RANK.indexOf(b.make))[0]!));
  }
  return out;
}
