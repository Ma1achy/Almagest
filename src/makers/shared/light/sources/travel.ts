import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { LIGHT_SPEED_M_S } from '../../../../core/physics/light/spectrum/bands';
import type { Vec3 } from '../records';
import { type DatedLight, type CandidateLightSource } from './records';
import { subVec, normVec } from './vector';

export function datedShare(emitted: Moment, dated: DatedLight | undefined): number {
  if (!dated) return 1;
  if (emitted < dated.start || emitted > dated.end) return 0;
  if (emitted < dated.peak) return seconds(emitted - dated.start) / seconds(dated.peak - dated.start);
  if (emitted > dated.peak) return seconds(dated.end - emitted) / seconds(dated.end - dated.peak);
  return 1;
}

export function solveRetardedDirect(
  observerPosM: Vec3,
  observerMoment: Moment,
  positionAt: CandidateLightSource['positionAt'],
): { readonly sourcePosM: Vec3; readonly distanceM: number; readonly delayS: number; readonly emittedMoment: Moment } {
  if (typeof positionAt !== 'function') {
    const { length } = normVec(subVec(positionAt, observerPosM));
    const delayS = length / LIGHT_SPEED_M_S;
    return {
      sourcePosM: positionAt,
      distanceM: length,
      delayS,
      emittedMoment: observerMoment - steps(delayS),
    };
  }
  // source: 3 fixed-point retarded-time iterations t_emit = t_obs - |p_s(t_emit) - p_obs| / c converge to (v/c)^3.
  let tEmit = observerMoment;
  let pos = positionAt(tEmit);
  let distM = normVec(subVec(pos, observerPosM)).length;
  for (let i = 0; i < 3; i++) {
    tEmit = observerMoment - steps(distM / LIGHT_SPEED_M_S);
    pos = positionAt(tEmit);
    distM = normVec(subVec(pos, observerPosM)).length;
  }
  const delayS = distM / LIGHT_SPEED_M_S;
  return { sourcePosM: pos, distanceM: distM, delayS, emittedMoment: observerMoment - steps(delayS) };
}
