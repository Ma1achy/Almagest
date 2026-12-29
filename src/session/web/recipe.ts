import { defaultCosmology } from '../../core/physics/cosmology';
import { succeeded, type Result } from '../../core/result';
import { cosmicInstantAt } from '../../universe/ages/cosmic-time';
import { galaxiesOf } from '../../universe/census/causes';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import { cosmologyIn, type Common } from '../../universe/common';
import type { Moment } from '../../universe/time/clock';
import { litNowAt, nowAt, type DarkTime, type Now } from '../../universe/time/now';

export function catalogueCauses(how: Common): CatalogueCauses | undefined {
  const galaxies = galaxiesOf(how), cosmology = cosmologyIn(how);
  return cosmology === defaultCosmology() ? galaxies : { ...galaxies, cosmology: cosmology.numbers };
}

export function recipeNow(how: Common, moment: Moment, stars = true): Result<Now, DarkTime> {
  const cosmos = cosmologyIn(how), checked = stars ? litNowAt(how, moment, cosmos) : nowAt(how, moment, cosmos);
  if (!checked.ok || cosmos === defaultCosmology()) return checked;
  const instant = cosmicInstantAt(moment, how);
  return instant.ok ? succeeded({ eta: instant.value.etaMpc, a: instant.value.scaleFactor }) : instant;
}
