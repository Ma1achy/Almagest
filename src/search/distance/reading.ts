import { scale } from '../../core/math/vec';
import { broken } from '../../core/result';
import type { StarAt } from '../../names/place/where';
import type { TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import { starSeed } from '../../universe/address';
import { placeKey } from '../../universe/address/place-key';
import type { LocatedStar } from './field';

export function catalogueStar(galaxy: string, unitPc: number, star: Omit<StarAt, 'seed'> & { massSun?: number; atPc?: TreeStar['atPc'] }): TreeStar {
  const place = star.in;
  if (!place) return broken('A catalogue star must carry its block and rank.');
  const { massSun } = star;
  if (massSun === undefined) return broken('Read stellar mass from the point or cluster that owns the rank.');
  return {
    address: placeKey({ galaxy, star: place }), place, atPc: star.atPc ?? scale(star.at, unitPc),
    ageGyr: star.age, get ironDex() { return star.metals; }, lightLsunR: star.light, massSun,
    ...star.dead && { progenitorMassSun: star.dead },
  };
}

export function locatedStar(galaxySeed: number, unitPc: number, star: TreeStar): LocatedStar {
  return {
    seed: starSeed(galaxySeed, star.place), in: star.place, at: scale(star.atPc, 1 / unitPc), atPc: star.atPc,
    massSun: star.massSun, age: star.ageGyr, light: star.lightLsunR, metals: star.ironDex,
    ...star.progenitorMassSun && { dead: star.progenitorMassSun },
  };
}
