import { inventory, totalMass } from '../elements';
import { solar } from '../solar';
import { condensation } from './condensation';
import { type BirthDisc, discAt } from './birth-disc';
import { Chance, S, ten } from './chance';
import type { Sort } from './ingredients';

const reference = condensation(solar);
const solarIce = totalMass(reference.water) / totalMass(reference.rock);

export function gather(disc: BirthDisc, orbitAu: number, sort: Sort, c: Chance, j: number, wet: number) {
  const small = sort === 'tight' || sort === 'rocky';
  // source: make.company, migrated giants grew beyond the water line. Refractories stop at the rock front.
  const formedAu = Math.max(orbitAu, small ? disc.rockLineAu : disc.waterLineAu);
  const local = discAt(disc, formedAu);
  const frozen = formedAu >= disc.waterLineAu;
  // source: planet-discs-3 system.py inner delivery distribution, recast as fraction of planetesimals
  // arriving from outside the water line at the solar ice/rock ratio.
  let delivered = 1;
  if (disc.settlingAu <= disc.waterLineAu) delivered = 0;
  else if (!frozen) {
    const target = c.u(S.planet, j, 4) >= (sort === 'tight' ? .15 : .03) * wet
      ? .0003 * ten(.8 * c.n(S.planet, j, 1)) * wet : .05 + .4 * c.u(S.planet, j, 5);
    delivered = target >= 1 ? 1 : Math.min(1, target / (1 - target) / solarIce);
  }
  const grains = frozen ? local.solid : inventory(e => local.solid[e] + delivered * disc.water[e]);
  const solids = totalMass(grains);
  const ice = delivered * totalMass(disc.water), carbonIce = formedAu >= disc.coLineAu ? totalMass(disc.co) : 0;
  const gas = frozen ? local.gas : inventory(e => Math.max(0, local.gas[e] - delivered * disc.water[e]));
  const vapour = totalMass(gas);
  const iron = grains.Fe / solids, water = ice / solids, co = carbonIce / solids;
  return { sort, small, formedAu, delivered, iron, water, co, rock: 1 - iron - water - co, solids, vapour,
    grains: inventory(e => grains[e] / solids), gas: inventory(e => gas[e] / vapour) };
}
export type Gathered = ReturnType<typeof gather>;
