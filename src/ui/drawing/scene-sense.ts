import type { ObsState, SenseObs } from '../../makers/cosmos/galaxy/obs';

export function senseOf(sensed: SenseObs | undefined, now: ObsState, lent: SenseObs | null): { obs: ObsState | null; lent: SenseObs | null } {
  const kept = lent && now.sense === lent.sense ? lent : null;
  if (sensed) return now.sense && !kept ? { obs: null, lent: null } : { obs: { ...now, senseCold: undefined, senseWarm: undefined, ...sensed }, lent: sensed };
  return { obs: kept ? { ...now, sense: undefined, senseCold: undefined, senseWarm: undefined } : null, lent: null };
}
