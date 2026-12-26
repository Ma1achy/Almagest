/** Every place where things grow, by name. */
import { farOf, isWork, recordOf, type WorkId } from '../../made/works/index';
import { CAUSED, CausedPlace, OF_CASTS } from './caused';
import type { Maker } from '../../ground/makers';
import { bankPlace, hasBank } from './bank';
import { NICHES, NichePlace, nicheSky } from './niche';
import { LivingPlace, PLACES, type Living, type OldSky } from './places';

export type LivingId = `${'p' | 'c' | 's' | 'l' | 'n'}-${string}` | WorkId | 'meadow' | 'autumn wood' | 'mangrove' | 'bog' | 'close wood';
export const LIVING = [...new Set([...Object.keys(PLACES), ...Object.keys(CAUSED), ...NICHES])] as readonly LivingId[];
/** Those that open as places of their own: lands of the old animals open with their animals (src/makers/fauna/cast/worlds.ts). */
export const LIVING_ALONE: readonly LivingId[] = LIVING.filter(m => !OF_CASTS.includes(m));
/** Also the land under the old makers' buildings (src/makers/made/works), which is not in the list: each is dear to make. */
export { farOf, isWork };
/** How far such a place goes, m. */
export const LIVING_REACH = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id.startsWith('n-') ? new NichePlace(id) : id in PLACES ? new LivingPlace(id) : new CausedPlace(isWork(id) ? recordOf(id) : CAUSED[id]!())); return p; }
/** The light of its old picture, without waiting for the place. */
export const livingSky = (id: LivingId): OldSky => id.startsWith('n-') ? nicheSky(id) : livingPlace(id).sky;
/** What grows at a place, whoever made its ground; null where nothing does. */
export const grownAt = (m: Maker): Living | null => (LIVING as readonly string[]).includes(m) ? livingPlace(m as LivingId) : hasBank(m) ? bankPlace(m as Parameters<typeof bankPlace>[0]) : null;
