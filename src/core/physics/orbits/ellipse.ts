import { atan2, cos, sin } from '../../math/det';
import { scale, TAU, type Vector3 } from '../../math/vec';
import type { Metres, Radians, Seconds } from '../../units';
import { anomaly, atAnomaly, axes, positionAtAnomaly, type Basis, type Elements, type State } from './conic';

// source: Universal Kepler equation with unit semimajor axis and gravitational parameter. The universal anomaly is then E.
export function eccentricAnomaly(turn: number, eccentricity: number): Radians {
  const fraction = turn - Math.floor(turn);
  const meanRad = TAU * (fraction > .5 ? fraction - 1 : fraction);
  const angleRad = anomaly(1, 1 - eccentricity, eccentricity, meanRad);
  return angleRad < 0 ? angleRad + TAU : angleRad;
}

// source: Kepler's equation from the true anomaly, Murray & Dermott 1999, eq. 2.46 and 2.52
export function meanTurnAt(trueAnomalyRad: Radians, e: number): number {
  const half = trueAnomalyRad / 2;
  const eccentric = 2 * atan2(Math.sqrt(1 - e) * sin(half), Math.sqrt(1 + e) * cos(half));
  return meanTurnFromEccentric(eccentric, e);
}

export function meanTurnFromEccentric(angleRad: Radians, e: number): number {
  return (angleRad - e * sin(angleRad)) / TAU;
}

type Ellipse = Pick<Elements, 'inc' | 'node' | 'peri' | 'e'> & { a: number };

const centred = (angleRad: Radians) => angleRad - Math.round(angleRad / TAU) * TAU;

// source: Universal anomaly x = sqrt(a) E. Use the unit ellipse so the result keeps the input length unit.
export function along(orbit: Ellipse, eccentricRad: Radians, basis: Basis = axes(orbit)): Vector3 {
  return positionAtAnomaly(1 - orbit.e, orbit.e, centred(eccentricRad), basis, orbit.a);
}

// source: Kepler's third law. A unit ellipse has period 2π. Its length scale is a and its speed scale is 2πa/P.
export function stateAtTurn(orbit: { a: Metres; e: number }, turn: number, periodS: Seconds, basis: Basis): State {
  const angleRad = centred(eccentricAnomaly(turn, orbit.e));
  const state = atAnomaly({ mu: 1, q: 1 - orbit.e, e: orbit.e }, angleRad, basis, orbit.a);
  return { r: state.r, v: scale(state.v, TAU * orbit.a / periodS) };
}
