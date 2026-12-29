/** Animals of Earth, of now and of other ages, grown from records of measured bones and flesh (src/makers/fauna/cast). */
import { placedCasts } from '../../makers/fauna/cast/placed';
import { animalKind } from '../../makers/fauna/kind';

export const animal = animalKind('animal', placedCasts(false));
