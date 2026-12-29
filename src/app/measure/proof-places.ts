import { numberOf, readNumber } from '../../names/number';
import { USUAL_UNIVERSE } from '../../names/universe';
import { FarStars } from '../../search/far';
import { drawnSeed, galaxySeed } from '../../universe/address';
import { keyOf, openCatalogue } from '../../universe/catalogue';
import { findPlace, type PlaceId, type UniversePlace } from '../bench/places';
import { Unverified } from './proof';

// source: Sky.search in the usual universe for the bench's isolated spiral and disc, FarStars.ring in the disc for a rock and a sea.
const field = 'UnG 4V8H NWC4-K', rock = 'UnS 4Q6Q VGG4-MSEJM88000Y-A1-W', sea = 'UnS 4Q6Q VGG4-ACPJMGG01DED-A5-Z';

function address(number: string) {
  const target = readNumber(number);
  if ('wrong' in target) throw new Unverified(target.wrong);
  return target;
}

export const proofDisc = () => address(sea).galaxy;

export class ProofPlaces {
  readonly sky = openCatalogue({ seed: USUAL_UNIVERSE });
  private readonly stars = new FarStars(this.sky, USUAL_UNIVERSE);

  resolve(id: PlaceId): UniversePlace {
    const template = findPlace(id), view = template.view;
    if (id === 'cluster' || id === 'merger') throw new Unverified('No catalogue target for this camera.');
    const target = address(id === 'galaxy' ? field : id === 'ground' ? rock : sea);
    const { galaxy } = target;
    if (drawnSeed(USUAL_UNIVERSE, galaxy) >>> 0 !== galaxySeed(USUAL_UNIVERSE, galaxy))
      throw new Unverified('Galaxy ' + keyOf(galaxy) + ' has a drawing seed that does not match its address.');
    const where: UniversePlace['where'] = { galaxy };
    if (id !== 'disc' && id !== 'galaxy') {
      const star = target.star && this.stars.star(galaxy, target.star);
      if (!star?.in) throw new Unverified('No star at that catalogue address.');
      where.star = star;
      if ('body' in view) {
        if (!target.body) throw new Unverified('No world in the star address.');
        where.body = target.body;
        // source: Growth.causes on the sea world, sunlit land above sea level. The rock faces its star at zero longitude.
        if ('lat' in view) where.point = id === 'plants' ? { lat: -35, lon: -25 } : { lat: 0, lon: 0 };
      }
    }
    const number = numberOf(where);
    if (!number) throw new Unverified('The visit has no catalogue number.');
    return { ...template, seed: USUAL_UNIVERSE, where, number, view: 'body' in view ? { ...view, body: where.body!, ...where.point } : view };
  }
}
