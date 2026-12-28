import { failed, succeeded, type Result } from '../../core/result';
import { moment, SECOND, steps, YEAR_S, type Moment } from '../time/clock';
import { FURTHEST_GYR } from '../time/limit';
import { defaultCosmology } from '../../core/physics/cosmology';
import { NONE, type Common } from '../common';
import { elapsedGyr, type TimeLimitFault } from '../time/now';

const cosmos = defaultCosmology();

// source: 96-bit signed clock reaches +-292 Gyr; stellar tracks are bounded at 250 Gyr within the clock range.
export const STELLAR_LAW_END_GYR = 250;
export const TODAY_COSMIC_GYR = cosmos.ageGyr(0);
// source: Julian year of 31,557,600 s in clock steps of 2^-32 s.
const YEAR_STEPS = BigInt(YEAR_S) * SECOND;

export interface CosmicInstant {
  readonly moment: Moment;
  readonly cosmicGyr: number;
  readonly etaMpc: number;
  readonly redshift: number;
  readonly scaleFactor: number;
  readonly linearGrowth: number;
}

export function startAgeGyr(how: Common = NONE): number {
  return how.began ?? TODAY_COSMIC_GYR;
}

export function cosmicGyrAt(time: Moment, how: Common = NONE): number {
  return startAgeGyr(how) + elapsedGyr(time);
}

export function momentFromDeltaGyr(deltaGyr: number): Moment {
  const totalYears = deltaGyr * 1e9;
  const wholeYears = Math.trunc(totalYears);
  const fracSeconds = (totalYears - wholeYears) * YEAR_S;
  return moment(BigInt(wholeYears) * YEAR_STEPS + steps(fracSeconds));
}

export function momentAtCosmicGyr(cosmicGyr: number, how: Common = NONE): Moment {
  return momentFromDeltaGyr(cosmicGyr - startAgeGyr(how));
}

export function cosmicInstantAt(time: Moment, how: Common = NONE): Result<CosmicInstant, TimeLimitFault> {
  const cosmicGyr = cosmicGyrAt(time, how);
  if (cosmicGyr <= 0) return failed({ kind: 'before-beginning', askedGyr: cosmicGyr });
  if (cosmicGyr > FURTHEST_GYR) {
    return failed({
      kind: 'beyond-law',
      law: 'cosmology',
      askedGyr: cosmicGyr,
      validFromGyr: 0,
      validToGyr: FURTHEST_GYR,
    });
  }
  const redshift = cosmos.redshiftAtAgeGyr(cosmicGyr);
  const etaMpc = cosmos.etaMpc(redshift);
  const scaleFactor = 1 / (1 + redshift);
  return succeeded({
    moment: time,
    cosmicGyr,
    etaMpc,
    redshift,
    scaleFactor,
    linearGrowth: cosmos.growth(redshift),
  });
}

export function momentAtEtaMpc(etaMpc: number, how: Common = NONE): Result<Moment, TimeLimitFault> {
  if (etaMpc <= 0) return failed({ kind: 'before-beginning', askedGyr: 0 });
  const maxEta = cosmos.etaMpc(cosmos.redshiftAtAgeGyr(FURTHEST_GYR));
  if (etaMpc > maxEta) {
    return failed({
      kind: 'beyond-law',
      law: 'cosmology',
      askedGyr: cosmos.ageGyr(cosmos.redshiftAtEtaMpc(etaMpc)),
      validFromGyr: 0,
      validToGyr: FURTHEST_GYR,
    });
  }
  if (etaMpc === cosmos.etaNowMpc && how.began === undefined) return succeeded(0n);
  const redshift = cosmos.redshiftAtEtaMpc(etaMpc);
  const cosmicGyr = cosmos.ageGyr(redshift);
  return succeeded(momentAtCosmicGyr(cosmicGyr, how));
}
