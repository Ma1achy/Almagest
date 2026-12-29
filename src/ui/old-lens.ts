/**
 * The lens of each old picture that was drawn with one, for the places that open by name (observe/focus.ts): half its width and its sharp distance, m, by the words `lens` and `focus` of its own record.
 * alien-  the records of the imagined places (alien/views.json). place-  living-ground/places.ts and living-places/more.ts; the page does not ask their makers for it (tests/unit/focus.test.ts holds the two together).
 */
import { oldView, type AlienView } from '../alien/places';
import type { LivingId } from '../flora/sites/all';
import type { OldLens } from '../photometric/observe/focus';

export type Glass = Pick<OldLens, 'radiusM' | 'focusM'>;
const KNEE: Glass = { radiusM: 0.0035, focusM: 1.55 };
export const LIVING_LENS: Readonly<Record<string, Glass>> = {
  meadow: { radiusM: 0.003, focusM: 2.8 }, 'p-meadow': { radiusM: 0.003, focusM: 2.8 }, 'p-alpine': { radiusM: 0.0025, focusM: 3.5 }, 'c-flowers': { radiusM: 0.0055, focusM: 0.62 }, 'c-fungi': { radiusM: 0.0035, focusM: 0.52 },
  'l-meadow-1m': KNEE, 'l-taiga-1m': KNEE, 'l-savanna-1m': KNEE, 'l-alpine-1m': KNEE, 'l-rainforest-1m': KNEE, 'l-tundra-1m': KNEE,
};
export const livingLens = (id: LivingId | string): Glass | undefined => LIVING_LENS[id];
export function alienLens(v: AlienView): Glass | undefined { const { lens, focus } = oldView(v) as { lens?: unknown; focus?: unknown }; return Number(lens) > 0 && Number(focus) > 0 ? { radiusM: Number(lens), focusM: Number(focus) } : undefined; }
