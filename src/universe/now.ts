import { LAWS, type Common } from './common';
import { seconds, YEAR_S, type Moment } from './clock';
import { ageAt, ETA_NOW, etaOf, snap, zAtAge, zOfEta } from './cosmology';

/** `eta`: conformal time, Mpc; `a`: size of the universe over that of today, by which a way in the catalogue's fixed (comoving) Mpc is one that can be flown. */
export interface Now { eta: number; a: number }
export const TODAY: Now = { eta: ETA_NOW, a: 1 };
const todayGyr = ageAt(0);
const known = new Map<number, Now>();

export function nowIn(how: Common, time: Moment = 0n): Now {
  const ageGyr = (how.began ?? todayGyr) + seconds(time) / (1e9 * YEAR_S);
  if (ageGyr >= todayGyr) return TODAY;
  const eta = snap(etaOf(zAtAge(ageGyr)));
  if (eta === ETA_NOW) return TODAY;
  let now = known.get(eta);
  if (!now) known.set(eta, now = { eta, a: 1 / (1 + zOfEta(eta)) });
  return now;
}

export function lawsAt(how: Common, now: Now): Common {
  if (now.eta === nowIn(how).eta) return how;
  if (now.eta === ETA_NOW) return { ...how, began: undefined };
  return { ...how, began: Math.max(LAWS.began.least, ageAt(zOfEta(now.eta))) };
}
