/** The camera look a scene asks for, and the one that comes back after it. */
import { installLook } from '../../engine/camera/graph/observe';
import type { LookId } from '../../engine/camera/graph/looks';
import type { ObsState } from '../../makers/galaxy/types';
import type { SenseObs } from '../../engine/camera/senses/sense';

export interface Lent { /** Put on by a scene. */ on: LookId; /** What was in use before. */ before: ObsState }
/**
 * Settings for the scene that opens, or null where they stay as they are. A scene that names a look gets it; the next one that names none gets back what was there before,
 * unless the look was changed by hand in between: then that choice stays.
 */
export function lookOf(seenIn: LookId | undefined, now: ObsState, lent: Lent | null): { obs: ObsState | null; lent: Lent | null } {
  const kept = lent && now.look === lent.on ? lent : null;
  // A camera or look the visitor chose goes before that of any scene.
  if (now.lookChosen) return { obs: null, lent: null };
  if (!seenIn) return { obs: kept?.before ?? null, lent: null };
  if (now.look === seenIn) return { obs: null, lent: kept };
  const obs = structuredClone(now); installLook(obs, seenIn); return { obs, lent: { on: seenIn, before: kept?.before ?? structuredClone(now) } };
}
/** The same for a scene whose picture is made by another sense: it is taken back with the scene, unless another was chosen in between. */
export function senseOf(sensed: SenseObs | undefined, now: ObsState, lent: SenseObs | null): { obs: ObsState | null; lent: SenseObs | null } {
  const kept = lent && now.sense === lent.sense ? lent : null;
  if (sensed) return now.sense && !kept ? { obs: null, lent: null } : { obs: { ...now, senseCold: undefined, senseWarm: undefined, ...sensed }, lent: sensed };
  return { obs: kept ? { ...now, sense: undefined, senseCold: undefined, senseWarm: undefined } : null, lent: null };
}
