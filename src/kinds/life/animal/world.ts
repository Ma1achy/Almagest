import { placedCasts } from '../../../engine/simulate/life/fauna/cast-placed';
import { animalKind } from '../../../engine/simulate/life/fauna/kind';

export const animal = animalKind('animal', placedCasts(false));
