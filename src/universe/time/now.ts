import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { FIRST_STARS_GYR, type Common } from '../common';
import { FURTHEST_GYR } from './limit';
import { ETA_LAW_END, snap } from './epochs';
import { defaultCosmology } from '../../core/physics/cosmology';
import { seconds, YEAR_S, YEAR_STEPS, type Moment } from './clock';

const cosmos = defaultCosmology();

/** `eta`: conformal time, Mpc; `a`: size of the universe over that of today, by which a way in the catalogue's fixed (comoving) Mpc is one that can be flown. */
export interface Now { eta: number; a: number }
export const TODAY: Now = { eta: cosmos.etaNowMpc, a: 1 };
export const END_OF_LAWS: Now = { eta: ETA_LAW_END, a: 1 / (1 + cosmos.redshiftAtEtaMpc(ETA_LAW_END)) };
export const TODAY_COSMIC_GYR = cosmos.ageGyr(0);
export const COSMIC_MIN_GYR = cosmos.ageGyr(40);
const LAST_LIGHT_ETA_MPC = cosmos.etaMpc(cosmos.redshiftAtAgeGyr(FURTHEST_GYR));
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

export const startAgeGyr = (how: Common) => how.began ?? TODAY_COSMIC_GYR;
export const cosmicGyrAt = (time: Moment, how: Common) => startAgeGyr(how) + elapsedGyr(time);

const outsideCosmology = (askedGyr: number, validFromGyr: number): Result<never, TimeLimitFault> =>
  failed({ kind: 'beyond-law', law: 'cosmology', askedGyr, validFromGyr, validToGyr: FURTHEST_GYR });
export function checkedCosmicGyr(ageGyr: number, domain: 'catalogue' | 'light' = 'catalogue'): Result<number, TimeLimitFault> {
  if (ageGyr <= 0) return failed({ kind: 'before-beginning', askedGyr: ageGyr });
  const firstGyr = domain === 'catalogue' ? COSMIC_MIN_GYR : 0;
  return ageGyr < firstGyr || ageGyr > FURTHEST_GYR ? outsideCosmology(ageGyr, firstGyr) : succeeded(ageGyr);
}

export function cosmicGyrOfLight(etaMpc: number): Result<number, TimeLimitFault> {
  if (etaMpc <= 0) return checkedCosmicGyr(0, 'light');
  const ageGyr = cosmos.ageGyr(cosmos.redshiftAtEtaMpc(etaMpc));
  return etaMpc > LAST_LIGHT_ETA_MPC ? outsideCosmology(ageGyr, 0) : succeeded(Math.min(FURTHEST_GYR, ageGyr));
}

export function nowAt(how: Common, time: Moment = 0n): Result<Now, TimeLimitFault> {
  const age = checkedCosmicGyr(cosmicGyrAt(time, how));
  return age.ok ? succeeded(snappedNow(age.value)) : age;
}

export type DarkTime = TimeLimitFault | { readonly kind: 'before-first-stars'; readonly askedGyr: number };

export function litNowAt(how: Common, time: Moment): Result<Now, DarkTime> {
  const ageGyr = cosmicGyrAt(time, how);
  if (ageGyr > 0 && ageGyr <= FIRST_STARS_GYR) return failed({ kind: 'before-first-stars', askedGyr: ageGyr });
  const age = checkedCosmicGyr(ageGyr);
  return age.ok ? succeeded(snappedNow(age.value)) : age;
}

export function timeLimitWords(error: DarkTime): string {
  switch (error.kind) {
    case 'before-beginning': return 'That is before the universe began';
    case 'before-first-stars': return 'The first stars have not formed yet';
    case 'beyond-law': return `The laws here hold from ${error.validFromGyr.toPrecision(3)} to ${error.validToGyr.toPrecision(3)} billion years`;
    default: return unhandled(error);
  }
}

export function nowIn(how: Common, time: Moment = 0n): Now {
  const ageGyr = cosmicGyrAt(time, how);
  if (ageGyr === TODAY_COSMIC_GYR) return TODAY;
  return snappedNow(ageGyr);
}

export function lawsAt(how: Common, now: Now): Common {
  if (now.eta === nowIn(how).eta) return how;
  if (now.eta === cosmos.etaNowMpc) return { ...how, began: undefined };
  return { ...how, began: Math.max(COSMIC_MIN_GYR, cosmos.ageGyr(cosmos.redshiftAtEtaMpc(now.eta))) };
}
