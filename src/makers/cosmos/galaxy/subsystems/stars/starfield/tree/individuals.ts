import * as det from '../../../../../../../core/math/det';
import type { Moment } from '../../../../../../../universe/time/clock';
import { stellarMasses } from '../../../../physics/stars/masses';
import { add } from '../../../../../../../core/math/vec';
import { draw } from '../../../../../../../core/random/chain';
import { broken } from '../../../../../../../core/result';
import { starSeed, type StarPlace } from '../../../../../../../universe/address';
import { placeKey } from '../../../../../../../universe/address/place-key';
import { starOf } from '../../../../../../../universe/systems/bodies';
import type { GalaxyLaws } from '../../../../laws/face';
import { starTreePopulationAt } from '../../../../laws/local/matter';
import { inKiloparsecs } from '../../../../physics/reading';
import { relativeStarLuminosity } from '../../../../scene/stellar/luminosity';
import type { StarCell, TreeStar } from '../../gives';
import { stellarBirth } from '../birth';

// source: births/drifters reserves ranks 8192..9215, nebular/families starts clusters at 2^31.
export const FAINT_RANK = det.whole(2, 14);
export const inOwnCell = ([level, , , , rank]: StarPlace) => level > 0 && rank < FAINT_RANK;

export function individuals(galaxy: string, laws: GalaxyLaws, node: StarCell, moment: Moment): TreeStar[] {
  if (!node.count) return [];
  const sample = starTreePopulationAt(laws, inKiloparsecs(node.atPc), moment);
  if (!sample.ok) return broken('Every finite stellar leaf has a population: ' + sample.error.kind);
  const { count, massSun, lightLsunR } = node;
  const weights = Array.from({ length: count }, (_, rank) => {
    const place: StarPlace = [node.level, ...node.cell, FAINT_RANK + rank];
    const seed = starSeed(laws.record.seed, place);
    const offset = (axis: number) => node.edgePc * (draw(seed, 'star.offset', axis) - 0.5);
    const birth = stellarBirth(laws, sample.value, seed);
    const light = relativeStarLuminosity(draw(seed, 'star.light'));
    return { ...birth, place, atPc: add(node.atPc, [offset(0), offset(1), offset(2)]), light };
  });
  const lightSum = weights.reduce((sum, star) => sum + star.light, 0);
  const stars = weights.map(({ light, ...star }) => {
    const share = lightLsunR * light / lightSum;
    return { ...star, address: placeKey({ galaxy, star: star.place }), massSun: starOf(share, star.ageGyr).mass, lightLsunR: share };
  });
  const masses = stellarMasses(stars, massSun);
  for (const [i, star] of stars.entries()) star.massSun = masses[i]!;
  return stars;
}
