import { farOf, isWork, recordOf, type WorkId } from '../../../built/made/townscapes/index';
import { CAUSED, CausedPlace, OF_CASTS } from './caused';
import type { Maker } from '../../../land/local-ground/makers';
import { bankPlace, hasBank } from './bank';
import { NICHES, NichePlace, nicheSky } from './niche';
import { LivingPlace, PLACES, type Living, type OldSky } from './places';

export type LivingId = `${'p' | 'c' | 's' | 'l' | 'n'}-${string}` | WorkId | 'meadow' | 'autumn wood' | 'mangrove' | 'bog' | 'close wood';
export const LIVING = [...new Set([...Object.keys(PLACES), ...Object.keys(CAUSED), ...NICHES])] as readonly LivingId[];
export const LIVING_ALONE: readonly LivingId[] = LIVING.filter(m => !OF_CASTS.includes(m));
export { farOf, isWork };
type Metres = number;
export const LIVING_REACH: Metres = 1200;
const made = new Map<LivingId, Living>();
export function livingPlace(id: LivingId): Living { let p = made.get(id); if (!p) made.set(id, p = id.startsWith('n-') ? new NichePlace(id) : id in PLACES ? new LivingPlace(id) : new CausedPlace(isWork(id) ? recordOf(id) : CAUSED[id]!())); return p; }
export const livingSky = (id: LivingId): OldSky => id.startsWith('n-') ? nicheSky(id) : livingPlace(id).sky;
export const grownAt = (m: Maker): Living | null => (LIVING as readonly string[]).includes(m) ? livingPlace(m as LivingId) : hasBank(m) ? bankPlace(m as Parameters<typeof bankPlace>[0]) : null;
