import { STELLAR_POINT_FLOATS as stride } from '../../makers/cosmos/galaxy/types';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { catalogueAgeGyr, catalogueMassSun, deadBeside, held, SINGLE_STAR_LEVEL, starOf } from '../../session/galaxy/star';
import { starPlace } from '../../universe/address';
import type { LocatedStar } from './field';

export type Weight = Pick<LocatedStar, 'in' | 'at' | 'light' | 'age' | 'massSun' | 'metals' | 'dead'>;

export function visitWeights(galaxy: number, ctx: GalaxyStructureContext, oldestGyr: number,
  block: Float32Array, add: (star: Weight) => void) {
  const words = new Uint32Array(block.buffer, block.byteOffset, block.length);
  for (let i = 0; i < block.length; i += stride) {
    const raw = held(block, words, i);
    const place = starPlace(raw.word, raw.at), age = catalogueAgeGyr(raw.age);
    const star = {
      in: place, at: raw.at, light: raw.light, age,
      get massSun() { return catalogueMassSun(raw.light, age); },
      get metals() { return starOf(galaxy, ctx, raw).metals; },
    };
    if (raw.light > 0) add(star);
    if (place[0] < SINGLE_STAR_LEVEL) continue;
    const dead = deadBeside(galaxy, star, oldestGyr, ctx);
    if (dead) add(dead);
  }
}
