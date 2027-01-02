import { defaultCosmology } from '../../core/physics/cosmology';
import { succeeded, type Result } from '../../core/result';
import { cosmicInstantAt } from '../../universe/ages/cosmic-time';
import type { Common } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import type { Moment } from '../../universe/time/clock';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import { TODAY, litNowAt, nowAt, type Now } from '../../universe/time/now';
import type { DarkTime } from '../../universe/time/limit-words';

export { catalogueCauses } from '../../universe/catalogue/causes';

export const isUsualWeb = (now: Now, causes?: CatalogueCauses) => now.eta === TODAY.eta && !causes;

export function recipeNow(how: Common, moment: Moment, stars = true): Result<Now, DarkTime> {
  const cosmos = cosmologyIn(how), checked = stars ? litNowAt(how, moment, cosmos) : nowAt(how, moment, cosmos);
  if (!checked.ok || cosmos === defaultCosmology()) return checked;
  const instant = cosmicInstantAt(moment, how);
  return instant.ok ? succeeded({ eta: instant.value.etaMpc, a: instant.value.scaleFactor }) : instant;
}
