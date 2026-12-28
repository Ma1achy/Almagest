import { failed, succeeded, type Result } from '../../core/result';
import { LAWS, type Common } from '../common';
import { FURTHEST_GYR } from './limit';
import { ETA_LAW_END, snap } from './epochs';
import { defaultCosmology } from '../../core/physics/cosmology';
import { SECOND, seconds, YEAR_S, type Moment } from './clock';

const cosmos = defaultCosmology();

/** `eta`: conformal time, Mpc; `a`: size of the universe over that of today, by which a way in the catalogue's fixed (comoving) Mpc is one that can be flown. */
export interface Now { eta: number; a: number }
export const TODAY: Now = { eta: cosmos.etaNowMpc, a: 1 };
export const END_OF_LAWS: Now = { eta: ETA_LAW_END, a: 1 / (1 + cosmos.redshiftAtEtaMpc(ETA_LAW_END)) };
const todayGyr = cosmos.ageGyr(0);
export const COSMIC_MIN_GYR = cosmos.ageGyr(40);
// source: Julian year of 31,557,600 s in clock steps of 2^-32 s.
const YEAR_STEPS = BigInt(YEAR_S) * SECOND;
const known = new Map<number, Now>();

export type TimeLimitFault =
  | { readonly kind: 'before-beginning'; readonly askedGyr: number }
  | { readonly kind: 'beyond-law'; readonly law: 'cosmology' | 'galaxy-evolution' | 'stellar-evolution'; readonly askedGyr: number; readonly validFromGyr: number; readonly validToGyr: number };

export function elapsedGyr(time: Moment): number {
  const years = time / YEAR_STEPS;
  const rest = time - years * YEAR_STEPS;
  return Number(years) * 1e-9 + seconds(rest) / (1e9 * YEAR_S);
}

function snappedNow(ageGyr: number): Now {
  if (ageGyr >= FURTHEST_GYR) return END_OF_LAWS;
  const eta = snap(cosmos.etaMpc(cosmos.redshiftAtAgeGyr(Math.max(COSMIC_MIN_GYR, ageGyr))));
  if (eta === cosmos.etaNowMpc) return TODAY;
  if (eta === ETA_LAW_END) return END_OF_LAWS;
  let now = known.get(eta);
  if (!now) known.set(eta, now = { eta, a: 1 / (1 + cosmos.redshiftAtEtaMpc(eta)) });
  return now;
}

export function nowAt(how: Common, time: Moment = 0n): Result<Now, TimeLimitFault> {
  const ageGyr = (how.began ?? todayGyr) + elapsedGyr(time);
  if (ageGyr <= 0) return failed({ kind: 'before-beginning', askedGyr: ageGyr });
  if (ageGyr < COSMIC_MIN_GYR || ageGyr > FURTHEST_GYR) {
    return failed({ kind: 'beyond-law', law: 'cosmology', askedGyr: ageGyr, validFromGyr: COSMIC_MIN_GYR, validToGyr: FURTHEST_GYR });
  }
  return succeeded(snappedNow(ageGyr));
}

export function nowIn(how: Common, time: Moment = 0n): Now {
  const ageGyr = (how.began ?? todayGyr) + elapsedGyr(time);
  if (ageGyr === todayGyr) return TODAY;
  return snappedNow(ageGyr);
}

export function lawsAt(how: Common, now: Now): Common {
  if (now.eta === nowIn(how).eta) return how;
  if (now.eta === cosmos.etaNowMpc) return { ...how, began: undefined };
  return { ...how, began: Math.max(LAWS.began.least, cosmos.ageGyr(cosmos.redshiftAtEtaMpc(now.eta))) };
}
