import { numberOf, readNumber } from '../../names/number';
import { USUAL_UNIVERSE } from '../../names/universe';
import { drawnSeed, galaxySeed } from '../../universe/address';
import { keyOf, openCatalogue } from '../../universe/catalogue';
import { NONE } from '../../universe/common';
import { resolveStar } from '../bench/resolve-star';
import { findPlace, type PlaceId, type UniversePlace } from '../bench/places';
import { Unverified } from './proof';

export const proofDisc = () => findPlace('planet').where.galaxy;

export class ProofPlaces {
  readonly sky = openCatalogue({ seed: USUAL_UNIVERSE });

  resolve(id: PlaceId): UniversePlace {
    if (id === 'cluster' || id === 'merger') throw new Unverified('No catalogue target for this camera.');
    const place = findPlace(id);
    // source: Sky.search in the usual universe for the isolated spiral.
    const target = readNumber(id === 'galaxy' ? 'UnG 4V8H NWC4-K' : place.number);
    if ('wrong' in target) throw new Unverified(target.wrong);
    const galaxy = id === 'disc' ? proofDisc() : target.galaxy;
    if (drawnSeed(USUAL_UNIVERSE, galaxy) >>> 0 !== galaxySeed(USUAL_UNIVERSE, galaxy))
      throw new Unverified('Galaxy ' + keyOf(galaxy) + ' has a drawing seed that does not match its address.');
    const where = { ...place.where, galaxy };
    const number = numberOf(where);
    if (!number) throw new Unverified('The visit has no catalogue number.');
    const visit = { ...place, where, number };
    if (where.star) {
      if (!resolveStar(visit, this.sky, NONE)) throw new Unverified('No star at that catalogue address.');
      if ('body' in place.view && place.view.body !== target.body) throw new Unverified('No world in the star address.');
    }
    return visit;
  }
}
