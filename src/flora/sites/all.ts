/** Every place where things grow, by name. */
import { CAUSED, CausedPlace } from './caused';
import { LivingPlace, PLACES, type Living } from './places';

export type LivingId = keyof typeof PLACES | keyof typeof CAUSED;
export const LIVING = [...Object.keys(PLACES), ...Object.keys(CAUSED)] as readonly LivingId[];
/** How far such a place goes, m. */
export const LIVING_REACH = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id in PLACES ? new LivingPlace(id as keyof typeof PLACES) : new CausedPlace(id as keyof typeof CAUSED)); return p; }
