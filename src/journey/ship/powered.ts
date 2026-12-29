import { asinh, hypot } from '../../core/math/det';
import { add, clamp, ease, scale, sub } from '../../core/math/vec';
import { lightSpeedMS } from '../../core/physics/constants';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import type { MetresPerSecond2, Seconds } from '../../core/units';
import type { AnswerFault } from '../../universe/address/faces';
import { steps, validMoment, written } from '../../universe/time/clock';
import type { Piece } from './record';

interface StraightLeg extends Piece {
  readonly fromM: Readonly<Vec3>;
  readonly toM: Readonly<Vec3>;
}

export interface Thrust extends StraightLeg {
  readonly kind: 'thrust';
  readonly accelerationMps2: MetresPerSecond2;
}

export interface Warp extends StraightLeg {
  readonly kind: 'warp';
  readonly imagined: true;
}

const c = lightSpeedMS;
type OutsidePoweredFlight = Extract<AnswerFault, { kind: 'outside-law' }>;
const outside = (says: string): Result<never, OutsidePoweredFlight> => failed({ kind: 'outside-law', law: 'powered flight', says });
const distance = (fromM: Readonly<Vec3>, toM: Readonly<Vec3>) => hypot(...sub(toM, fromM));
const reachable = (t0: Seconds, t1: Seconds) => Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0 &&
  validMoment(written(steps(t0))) && validMoment(written(steps(t1))) && steps(t1) > steps(t0);

export function thrustLeg(frame: string, fromM: Readonly<Vec3>, toM: Readonly<Vec3>, accelerationMps2: MetresPerSecond2, t0: Seconds): Result<Thrust, OutsidePoweredFlight> {
  if (!(accelerationMps2 > 0 && Number.isFinite(accelerationMps2))) return outside('Choose a positive proper acceleration');
  // source: constant proper acceleration, x = c²/a (√(1 + (at/c)²) − 1), solved for midpoint time.
  const halfDistance = distance(fromM, toM) / 2;
  const gammaMinusOne = (halfDistance / c) * (accelerationMps2 / c);
  const halfS = Math.sqrt(gammaMinusOne) * Math.sqrt(2 + gammaMinusOne) * (c / accelerationMps2);
  const t1 = t0 + 2 * halfS;
  if (!reachable(t0, t1)) return outside('Choose distinct endpoints with a representable flight time');
  return succeeded({ kind: 'thrust', frame, fromM, toM, accelerationMps2, t0, t1, name: 'Burn and brake' } satisfies Thrust);
}

export function thrustAt(piece: Thrust, elapsedS: Seconds) {
  const lengthS = piece.t1 - piece.t0, halfS = lengthS / 2;
  const passedS = clamp(elapsedS, 0, lengthS), braking = passedS > halfS;
  const deltaM = sub(piece.toM, piece.fromM), distanceM = hypot(...deltaM);
  // source: flat spacetime hyperbolic motion, at/c = sinh(aτ/c), v/c = sinh(aτ/c)/cosh(aτ/c).
  const frequency = piece.accelerationMps2 / c;
  const sinh = frequency * (braking ? lengthS - passedS : passedS);
  const gamma = hypot(1, sinh);
  const speedMps = c * (sinh / gamma);
  const movedM = (speedMps * (braking ? lengthS - passedS : passedS)) * (gamma / (gamma + 1));
  const properS = asinh(sinh) / frequency;
  const aboard = braking ? 2 * asinh(frequency * halfS) / frequency - properS : properS;
  const r = braking ? add(piece.toM, deltaM, -movedM / distanceM) : add(piece.fromM, deltaM, movedM / distanceM);
  const v = speedMps === 0 ? [0, 0, 0] as Vec3 : scale(deltaM, speedMps / distanceM);
  return { r, v, aboard };
}

export function warpLeg(frame: string, fromM: Readonly<Vec3>, toM: Readonly<Vec3>, durationS: Seconds, t0: Seconds): Result<Warp, OutsidePoweredFlight> {
  const t1 = t0 + durationS, distanceM = distance(fromM, toM);
  if (!(distanceM > 0 && Number.isFinite(distanceM) && reachable(t0, t1))) return outside('Choose distinct endpoints and a positive warp time');
  return succeeded({ kind: 'warp', frame, fromM, toM, imagined: true, t0, t1, name: 'Imagined warp' } satisfies Warp);
}

// source: derivative of the quintic smoothstep in core/math/vec.ts.
export const easeSlope = (share: number) => 30 * share * share * (1 - share) * (1 - share);

export function warpAt(piece: Warp, elapsedS: Seconds) {
  const lengthS = piece.t1 - piece.t0, aboard = clamp(elapsedS, 0, lengthS);
  const share = aboard / lengthS, displacement = sub(piece.toM, piece.fromM);
  const rate = easeSlope(share) / lengthS;
  const r = share === 1 ? [...piece.toM] as Vec3 : add(piece.fromM, displacement, ease(share));
  return { r, v: rate === 0 ? [0, 0, 0] as Vec3 : scale(displacement, rate), aboard };
}
