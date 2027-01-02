import { succeeded, type Result } from '../../core/result';
import type { Common } from '../common';
import { cosmologyIn } from '../cosmology';
import type { Moment } from '../time/clock';
import { firstLightEpoch } from '../time/afterglow';
import { FIRST_STARS_GYR, FURTHEST_GYR } from '../time/limit';
import type { TimeLimitFault } from '../time/limit-words';
import { cosmicInstantAt, momentAtCosmicGyr } from './cosmic-time';
import type { AgeState } from './face';

export function universeAgeAt(moment: Moment, how: Common): Result<AgeState, TimeLimitFault> {
  const instant = cosmicInstantAt(moment, how);
  if (!instant.ok) return instant;
  const cosmic = instant.value, radiated = firstLightEpoch(cosmologyIn(how));
  const at = (cosmicGyr: number) => momentAtCosmicGyr(cosmicGyr, how);
  const stage = cosmic.cosmicGyr < radiated.cosmicGyr ? 'opaque plasma'
    : cosmic.cosmicGyr < FIRST_STARS_GYR ? 'dark ages' : 'after the first stars';
  return succeeded({
    phase: cosmic.cosmicGyr < FIRST_STARS_GYR ? 'being born' : 'living',
    stage,
    born: at(0),
    ageGyr: cosmic.cosmicGyr,
    cosmic,
    changes: [
      { what: 'First light', moment: at(radiated.cosmicGyr), why: 'Electrons joined nuclei and light could travel through the gas' },
      { what: 'First stars', moment: at(FIRST_STARS_GYR), why: 'Gas fell into the first haloes and cooled enough to form stars' },
      { what: 'End of the laws', moment: at(FURTHEST_GYR), why: 'This model’s timeline ends here' },
    ],
  });
}
