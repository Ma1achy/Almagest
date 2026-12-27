import { placedCasts } from '../../makers/fauna/cast/placed';
import { animalKind } from '../../makers/fauna/kind';

export const animal = animalKind('animal', placedCasts(false));
