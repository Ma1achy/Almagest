import { inventory, totalMass } from '../../elements';
import { solar } from '../../time/solar';
import { condensation } from './condensation';
import type { BirthDisc } from './birth-disc';
import { Chance, STREAM_IDS, ten } from '../chance';
import { grainsAt } from '../discs/grains';
import type { Sort } from '../discs/ingredients';

const reference = condensation(solar);
const dry = totalMass(reference.rock) + totalMass(reference.sulphide) + totalMass(reference.soot);
const solarIce = totalMass(reference.water) / dry;

export function gather(disc: BirthDisc, orbitAu: number, sort: Sort, c: Chance, j: number, wet: number) {
  const small = sort === 'tight' || sort === 'rocky';
  // source: make.company, migrated giants grew beyond the water line. Refractories stop at the rock front.
  const formedAu = Math.max(orbitAu, small ? disc.rockLineAu : disc.waterLineAu);
  const frozen = formedAu >= disc.waterLineAu;
  // source: planet-discs-3 system.py inner delivery distribution, recast as a share of parent mass
  // from beyond the water line at the solar ice/rock ratio.
  let delivered = frozen ? 1 : 0;
  if (!frozen && disc.settlingAu > disc.waterLineAu) {
    const target = c.u(STREAM_IDS.planet, j, 4) >= (sort === 'tight' ? .15 : .03) * wet
      ? .0003 * ten(.8 * c.n(STREAM_IDS.planet, j, 1)) * wet : .05 + .4 * c.u(STREAM_IDS.planet, j, 5);
    delivered = target >= 1 ? 1 : Math.min(1, target / (1 - target) / solarIce);
  }
  const { grains, ice } = grainsAt(disc, formedAu, delivered);
  const solids = totalMass(grains), vapour = totalMass(disc.elements) - solids;
  const water = delivered * (disc.water.O + disc.water.H) / solids;
  return { sort, small, formedAu, delivered, iron: grains.Fe / solids, water, disc, ice, solids, vapour,
    grains: inventory(e => grains[e] / solids),
    gas: inventory(e => Math.max(0, disc.elements[e] - grains[e]) / vapour) };
}
export type Gathered = ReturnType<typeof gather>;
