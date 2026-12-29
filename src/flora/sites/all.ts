/** Every place where things grow, by name. */
import { farOf, isWork, recordOf, type WorkId } from '../../made/works/index';
import { CAUSED, CausedPlace } from './caused';
import { LivingPlace, PLACES, type Living } from './places';

export type LivingId = `${'p' | 'c' | 's' | 'l'}-${string}` | WorkId | 'meadow' | 'autumn wood' | 'mangrove' | 'bog';
export const LIVING = [...new Set([...Object.keys(PLACES), ...Object.keys(CAUSED)])] as readonly LivingId[];
/** Also the land under the old makers' buildings (src/made/works), which is not in the list: each is dear to make. */
export { farOf, isWork };
/** How far such a place goes, m. */
export const LIVING_REACH = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id in PLACES ? new LivingPlace(id) : new CausedPlace(isWork(id) ? recordOf(id) : CAUSED[id]!())); return p; }
