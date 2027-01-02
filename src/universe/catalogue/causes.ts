import { today } from '../../core/physics/cosmology/numbers';
import { galaxiesOf } from '../census/causes';
import { cosmicNumbersOf, type Common } from '../common';
import type { CatalogueCauses } from './cosmology';

export function catalogueCauses(how: Common): CatalogueCauses | undefined {
  const galaxies = galaxiesOf(how), cosmology = cosmicNumbersOf(how);
  return cosmology === today ? galaxies : { ...galaxies, cosmology };
}
