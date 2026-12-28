// source: cloud/stars-look-3 stars-look/look.py `Look`; the kept star's clock from scenes.py `sun`
import { seconds, steps, window, type Moment } from '../../../../universe/time/clock';
import { Chance } from '../../../../universe/systems/chance';
import { DAY } from '../../../../universe/systems/record';
import type { Draw } from './sun-groups';
import { sunAt, type SunLaws, type SunNow, type SunStar } from './sun-rows';

export const LAID = steps(900);
export interface Kept { cycle: number; since?: bigint }
export const groupsClock = (at: Moment, laws: SunLaws, kept?: Kept): Moment => kept === undefined ? at : at - (kept.since ?? 0n) + steps((kept.cycle * laws.cycle + 3) * DAY);
export function starNow(star: SunStar, groups: Moment): SunNow {
  return sunAt(star, seconds(window(groups, LAID).number * LAID) / DAY, uid => {
    const chance = new Chance(star.seed >>> 0, Math.imul(uid + 1, 0x85ebca6b) >>> 0);
    let drawn = 0;
    return { u: () => chance.u(1, drawn++), n: () => chance.n(2, drawn++) } satisfies Draw;
  });
}
