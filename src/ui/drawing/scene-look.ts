import { installLook } from '../../engine/render/camera/graph/observe';
import type { LookId } from '../../engine/render/camera/graph/looks';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';
import type { SenseObs } from '../../makers/cosmos/galaxy/obs';

export interface Lent {   on: LookId;   before: ObsState }
export function lookOf(seenIn: LookId | undefined, now: ObsState, lent: Lent | null): { obs: ObsState | null; lent: Lent | null } {
  const kept = lent && now.look === lent.on ? lent : null;
  if (now.lookChosen) return { obs: null, lent: null };
  if (!seenIn) return { obs: kept?.before ?? null, lent: null };
  if (now.look === seenIn) return { obs: null, lent: kept };
  const obs = structuredClone(now); installLook(obs, seenIn); return { obs, lent: { on: seenIn, before: kept?.before ?? structuredClone(now) } };
}
export function senseOf(sensed: SenseObs | undefined, now: ObsState, lent: SenseObs | null): { obs: ObsState | null; lent: SenseObs | null } {
  const kept = lent && now.sense === lent.sense ? lent : null;
  if (sensed) return now.sense && !kept ? { obs: null, lent: null } : { obs: { ...now, senseCold: undefined, senseWarm: undefined, ...sensed }, lent: sensed };
  return { obs: kept ? { ...now, sense: undefined, senseCold: undefined, senseWarm: undefined } : null, lent: null };
}
