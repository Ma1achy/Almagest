import { seedOf } from '../names/universe';
import { galaxiesOf, type Settings } from '../universe/common';

export function universeWish(obs: Settings & { universeSeed?: number; universeAt?: string }) {
  return JSON.stringify([seedOf(obs), obs.began, galaxiesOf(obs), obs.universeAt]);
}
