/** Every place where things grow, by name. */
import { CAUSED, CausedPlace } from './caused';
import { LivingPlace, PLACES, type Living } from './places';

export type LivingId = `${'p' | 'c' | 's' | 'l'}-${string}` | 'meadow' | 'autumn wood' | 'mangrove' | 'bog';
export const LIVING = [...new Set([...Object.keys(PLACES), ...Object.keys(CAUSED)])] as readonly LivingId[];
/** How far such a place goes, m. */
export const LIVING_REACH = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id in PLACES ? new LivingPlace(id) : new CausedPlace(id)); return p; }
