/** Every place where things grow, by name. */
import { isWork, recordOf, type WorkId } from '../../made/works/index';
import { CAUSED, CausedPlace, OF_CASTS } from './caused';
import type { Maker } from '../../ground/makers';
import { bankPlace, hasBank } from './bank';
import { LivingPlace, PLACES, type Living } from './places';

export type LivingId = `${'p' | 'c' | 's' | 'l'}-${string}` | WorkId | 'meadow' | 'autumn wood' | 'mangrove' | 'bog';
export const LIVING = [...new Set([...Object.keys(PLACES), ...Object.keys(CAUSED)])] as readonly LivingId[];
/** Those that open as places of their own: lands of the old animals open with their animals (src/fauna/cast/worlds.ts). */
export const LIVING_ALONE: readonly LivingId[] = LIVING.filter(m => !OF_CASTS.includes(m));
/** Also the land under the old makers' buildings (src/made/works), which is not in the list: each is dear to make. */
export { isWork };
/** How far such a place goes, m. */
export const LIVING_REACH = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id in PLACES ? new LivingPlace(id) : new CausedPlace(isWork(id) ? recordOf(id) : CAUSED[id]!())); return p; }
/** What grows at a place, whoever made its ground; null where nothing does. */
export const grownAt = (m: Maker): Living | null => (LIVING as readonly string[]).includes(m) ? livingPlace(m as LivingId) : hasBank(m) ? bankPlace(m as Parameters<typeof bankPlace>[0]) : null;
