/** Animals of Earth, of now and of other ages, grown from records of measured bones and flesh (src/fauna/cast). */
import { placedCasts } from '../../fauna/cast/placed';
import { animalKind } from '../../fauna/kind';

export const animal = animalKind('animal', placedCasts(false));
