import { succeeded, type Result } from '../../core/result';
import { moment, steps, YEAR_S, YEAR_STEPS, type Moment } from '../time/clock';
import { defaultCosmology } from '../../core/physics/cosmology';
import { NONE, type Common } from '../common';
import { checkedCosmicGyr, cosmicGyrAt, cosmicGyrOfLight, startAgeGyr, type TimeLimitFault } from '../time/now';

const cosmos = defaultCosmology();

// source: 96-bit signed clock reaches +-292 Gyr; stellar tracks are bounded at 250 Gyr within the clock range.
export const STELLAR_LAW_END_GYR = 250;

export interface CosmicInstant {
  readonly moment: Moment;
  readonly cosmicGyr: number;
  readonly etaMpc: number;
  readonly redshift: number;
  readonly scaleFactor: number;
  readonly linearGrowth: number;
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
  const age = checkedCosmicGyr(cosmicGyrAt(time, how), 'light');
  if (!age.ok) return age;
  const cosmicGyr = age.value;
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
  if (etaMpc === cosmos.etaNowMpc && how.began === undefined) return succeeded(0n);
  const age = cosmicGyrOfLight(etaMpc);
  return age.ok ? succeeded(momentAtCosmicGyr(age.value, how)) : age;
}
