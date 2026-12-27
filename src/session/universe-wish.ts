import { seedOf } from '../names/universe';
import { commonIn, galaxiesOf, type Settings } from '../universe/common';
import { nowIn } from '../universe/now';
import type { Moment } from '../universe/clock';

export function universeWish(obs: Settings & { universeSeed?: number; universeAt?: string }, time: Moment = 0n) {
  return JSON.stringify([seedOf(obs), obs.began, galaxiesOf(obs), nowIn(commonIn(obs), time).eta, obs.universeAt]);
}
