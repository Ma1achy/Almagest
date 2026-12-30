import { defaultCosmology } from '../../core/physics/cosmology';
import { galaxiesOf } from '../census/causes';
import { cosmologyIn, type Common } from '../common';
import type { CatalogueCauses } from './cosmology';

export function catalogueCauses(how: Common): CatalogueCauses | undefined {
  const galaxies = galaxiesOf(how), cosmology = cosmologyIn(how);
  return cosmology === defaultCosmology() ? galaxies : { ...galaxies, cosmology: cosmology.numbers };
}
