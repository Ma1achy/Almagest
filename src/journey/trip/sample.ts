import { scale, sub } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import type { Answer } from '../../universe/address/faces';
import { steps, written, type Moment } from '../../universe/time/clock';
import type { Leg, LegAt, LegKind } from './leg';
import type { Trip } from './plan';

export interface TripFix extends LegAt {
  readonly velocityMps: Vec3;
  readonly moment: string;
  readonly leg: number;
  readonly kind: LegKind;
  readonly says: string;
  readonly address: string;
  readonly outsideS: number;
  readonly aboardS: number;
}

export function legAt(trip: Trip, tS: number): { readonly leg: Leg; readonly index: number; readonly tS: number } {
  const t = Math.min(trip.durationS, Math.max(0, tS));
  let index = 0;
  while (index < trip.legs.length - 1 && t >= trip.legs[index + 1]!.startS) index++;
  const leg = trip.legs[index]!;
  return { leg, index, tS: Math.min(leg.durationS, t - leg.startS) };
}

// source: a central difference half a second wide, short beside any burn or turn of a route
const HALF_S = .5;
export function velocityAt(trip: Trip, leg: Leg, tS: number): Vec3 {
  const from = Math.max(0, tS - HALF_S), to = Math.min(leg.durationS, tS + HALF_S);
  if (!(to > from)) return [0, 0, 0];
  const a = leg.at(from), b = leg.at(to);
  const there = b.star === a.star ? b.positionM : sub(b.positionM, scale(trip.apartM, a.star - b.star));
  return scale(sub(there, a.positionM), 1 / (to - from));
}

export function tripAt(trip: Trip, when: Moment): Answer<TripFix> {
  if (!trip.legs.length) return failed({ kind: 'outside-law', law: 'route', says: 'The route has no legs' });
  const sinceS = Number(when - trip.order.departMoment) / Number(steps(1));
  const { leg, index, tS } = legAt(trip, sinceS);
  const at = leg.at(tS), outsideS = leg.startS + tS;
  const aboardS = trip.legs.slice(0, index).reduce((sum, before) => sum + before.aboardS, 0) + (leg.aboardAt?.(tS) ?? (leg.durationS > 0 ? leg.aboardS * tS / leg.durationS : 0));
  return succeeded({ ...at, velocityMps: velocityAt(trip, leg, tS), moment: written(trip.order.departMoment + steps(outsideS)), leg: index, kind: leg.kind, says: leg.says,
    address: trip.stars[at.star].address, outsideS, aboardS });
}
