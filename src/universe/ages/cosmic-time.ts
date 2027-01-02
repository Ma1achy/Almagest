import { succeeded, type Result } from '../../core/result';
import { moment, type Moment } from '../time/clock';
import { NONE, type Common } from '../common';
import { cosmologyIn } from '../cosmology';
import { checkedCosmicGyr, cosmicGyrAt, cosmicGyrOfLight, momentFromDeltaGyr, startAgeGyr } from '../time/now';
import type { TimeLimitFault } from '../time/limit-words';

export { momentFromDeltaGyr } from '../time/now';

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

export function momentAtCosmicGyr(cosmicGyr: number, how: Common = NONE): Moment {
  return moment(momentFromDeltaGyr(cosmicGyr) - momentFromDeltaGyr(startAgeGyr(how, cosmologyIn(how))));
}

export function cosmicInstantAt(time: Moment, how: Common = NONE): Result<CosmicInstant, TimeLimitFault> {
  const cosmos = cosmologyIn(how);
  const age = checkedCosmicGyr(cosmicGyrAt(time, how, cosmos), 'light');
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
  const cosmos = cosmologyIn(how);
  if (etaMpc === cosmos.etaNowMpc) return succeeded(momentAtCosmicGyr(cosmos.ageGyr(0), how));
  const age = cosmicGyrOfLight(etaMpc, cosmos);
  return age.ok ? succeeded(momentAtCosmicGyr(age.value, how)) : age;
}
