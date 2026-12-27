import { placedCasts } from '../../engine/life/fauna/cast-placed';
import { animalKind } from '../../engine/life/fauna/kind';

export const animal = animalKind('animal', placedCasts(false));
