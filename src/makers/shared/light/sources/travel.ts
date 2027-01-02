import { BoundedMap } from '../../../../core/memory/cache';
import { failed, succeeded, type Result } from '../../../../core/result';
import { dot, magnitude, scale, unit } from '../../../../core/math/vec';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { dopplerFactor } from '../../../../core/physics/light/spectrum/shift';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import { LIGHT_SPEED_M_S } from '../../../../core/physics/light/spectrum/bands';
import type { Vec3 } from '../records';
import { type DatedLight, type CandidateLightSource } from './records';
import { subVec } from './vector';

export function datedShare(emitted: Moment, dated: DatedLight | undefined): number {
  if (!dated) return 1;
  if (emitted < dated.start || emitted > dated.end) return 0;
  if (emitted < dated.peak) return seconds(emitted - dated.start) / seconds(dated.peak - dated.start);
  if (emitted > dated.peak) return seconds(dated.end - emitted) / seconds(dated.end - dated.peak);
  return 1;
}

export interface LightLeg {
  readonly sourcePosM: Vec3;
  readonly distanceM: number;
  readonly delayS: number;
  readonly emittedMoment: Moment;
  readonly direction: Vec3;
  readonly velocityMS: Vec3;
  readonly frequencyRatio: number;
  readonly fluxFactor: number;
}

type Position = CandidateLightSource['positionAt'];

// source: Centred difference with roundoff and truncation balanced at h / scale = epsilon^(1/3).
export function velocityAt(position: Position, time: Moment, scaleS: number): Vec3 {
  if (typeof position !== 'function') return [0, 0, 0];
  const step = steps(scaleS * Math.cbrt(Number.EPSILON)) || 1n;
  return scale(subVec(position(time + step), position(time - step)), 1 / seconds(2n * step));
}

type Leg = Result<LightLeg, LightFault>;
const known = new WeakMap<object, BoundedMap<string, Leg>>();

export function solveRetardedDirect(observerPosM: Vec3, observerMoment: Moment, positionAt: Position, receiverMS: Vec3 = [0, 0, 0]): Leg {
  if (typeof positionAt !== 'function') return legTo(observerPosM, observerMoment, positionAt, receiverMS);
  let legs = known.get(positionAt);
  if (!legs) known.set(positionAt, legs = new BoundedMap(64));
  const key = [...observerPosM, observerMoment, ...receiverMS].join(' ');
  let leg = legs.get(key);
  if (!leg) legs.set(key, leg = legTo(observerPosM, observerMoment, positionAt, receiverMS));
  return leg;
}

// source: Light cone t_obs - t_emit = |x_obs - x_emit(t_emit)| / c, secant iteration to clock or floating point resolution.
function legTo(observerPosM: Vec3, observerMoment: Moment, positionAt: Position, receiverMS: Vec3): Result<LightLeg, LightFault> {
  let delayS = 0;
  let previousS = 0;
  let previousResidual = 0;
  const receiverSpeedMS = magnitude(receiverMS);
  if (!(receiverSpeedMS < LIGHT_SPEED_M_S)) {
    return failed({ kind: 'unphysical-parameter', parameter: 'receiver speed (m/s)', value: receiverSpeedMS, expected: 'slower than light' });
  }
  let nearS = 0, farS = Infinity;
  for (;;) {
    const emittedMoment = observerMoment - steps(delayS);
    const sourcePosM = typeof positionAt === 'function' ? positionAt(emittedMoment) : positionAt;
    const path = subVec(observerPosM, sourcePosM);
    const distanceM = magnitude(path);
    const lightTimeS = distanceM / LIGHT_SPEED_M_S;
    const residual = lightTimeS - delayS;
    const resolutionS = Math.max(seconds(1n), Number.EPSILON * lightTimeS);
    if (Math.abs(residual) <= resolutionS) {
      const direction = unit(path, distanceM);
      const velocityMS = velocityAt(positionAt, emittedMoment, delayS);
      const speedMS = magnitude(velocityMS);
      if (!(speedMS < LIGHT_SPEED_M_S)) {
        return failed({ kind: 'unphysical-parameter', parameter: 'speedMS', value: speedMS, expected: 'slower than light' });
      }
      const sending = dopplerFactor(speedMS / LIGHT_SPEED_M_S, dot(direction, unit(velocityMS, speedMS)));
      const receiving = dopplerFactor(receiverSpeedMS / LIGHT_SPEED_M_S, dot(direction, unit(receiverMS, receiverSpeedMS)));
      // source: I_nu / nu^3 invariant, integrated over frequency. The receiving beam solid angle transforms as D^-2.
      const frequencyRatio = sending / receiving;
      const fluxFactor = sending ** 4 / receiving ** 2;
      return succeeded({ sourcePosM, distanceM, delayS: lightTimeS, emittedMoment, direction, velocityMS, frequencyRatio, fluxFactor });
    }
    if (residual > 0) nearS = delayS;
    else farS = delayS;
    const secant = delayS === 0 ? lightTimeS : delayS - residual * (delayS - previousS) / (residual - previousResidual);
    const next = Number.isFinite(farS) && !(secant > nearS && secant < farS) ? (nearS + farS) / 2 : secant;
    if (!(next > 0 && Number.isFinite(next)) || next === delayS || next === previousS) {
      return failed({ kind: 'unphysical-parameter', parameter: 'light delay (s)', value: next, expected: 'a causal, subluminal path' });
    }
    previousS = delayS;
    previousResidual = residual;
    delayS = next;
  }
}
