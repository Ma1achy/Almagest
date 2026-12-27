import * as det from '../../det';
import { childOf, draw } from '../../../core/chain';

// source: hasPlants in living/of-body and homely in craft/round.
export const LEAF_OXYGEN = .02, PEOPLE_AGE_GYR = 3;
// source: seaAir, the oxygen rise starts this long before its midpoint.
const FIRST_RISE_GYR = 1.1, LEAD_GYR = .3;
export const FIRST_OXYGEN_GYR = FIRST_RISE_GYR - LEAD_GYR;

// source: seaAir, the original spread in the time of oxygenation and share by number.
export function oxygenHistory(world: number, ageGyr: number) {
  const seed = childOf(world, 'land', 1);
  const air = (part: string) => draw(seed, `air.${part}`);
  const riseGyr = FIRST_RISE_GYR + 3.2 * det.pow(air('oxygen'), 1.3);
  const startGyr = riseGyr - LEAD_GYR, endGyr = riseGyr + .5;
  const t = Math.min(1, Math.max(0, (ageGyr - startGyr) / (endGyr - startGyr)));
  const up = t * t * (3 - 2 * t), share = up * (.06 + .28 * air('leaves'));
  return { air, up, o2: share > .005 ? Number(share.toFixed(3)) : 0 };
}
