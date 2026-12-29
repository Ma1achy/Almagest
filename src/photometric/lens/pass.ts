/** Where things stand on a fast pass (relativity study, flyby.py and films.py: eye_at, pass_view). Axes of a pass: along the flight, to the left of it, up. The light is lens/station.wgsl and lens/passing.wgsl. */
import { toShip } from './flight';
import type { V3 } from './path';
import { PASS_SECONDS, type Bent } from './scene';

type Pass = NonNullable<Extract<Bent, { kind: 'flight' }>['pass']>;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (a: readonly number[]): V3 => { const l = Math.sqrt(dot(a, a)); return [a[0]! / l, a[1]! / l, a[2]! / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The planet's own axes, its pole last, on the old picture's: there it flew along y, x to the right. Rows. */
const C = Math.cos(.42), S = Math.sin(.42), c = Math.cos(.2), s = Math.sin(.2), TILT: readonly V3[] = [[c, 0, s], [S * s, C, -S * c], [-C * s, S, C * c]];
/** The planet's first moon, on the old picture's axes. */
const FIRST = [-3.1, .55, .10];
export const PASSING_MOON = [0, 1, 2].map(i => TILT[0]![i]! * FIRST[0]! + TILT[1]![i]! * FIRST[1]! + TILT[2]![i]! * FIRST[2]!) as V3;
/** From the old picture's axes to those of a pass. */
export const turnedBack = (v: V3): V3 => [v[1], -v[0], v[2]];
/** A vector of a pass on the axes its shader works in. */
/** Along the flight, to its left, up, for a flight this way on axes whose third is up. */
export const along = (way: V3): V3[] => { const u = unit(way), left = unit(cross([0, 0, 1], u)); return [u, left, cross(u, left)]; };
export const passOwn = (what: Pass['what'], v: V3, way: V3 = [0, 1, 0]): V3 => { if (what === 'ocean') { const a = along(way); return [0, 1, 2].map(i => v[0] * a[0]![i]! + v[1] * a[1]![i]! + v[2] * a[2]![i]!) as V3; } if (what !== 'planet') return v; const o: V3 = [-v[1], v[0], v[2]]; return TILT.map(t => dot(t, o)) as V3; };
/** The axes of a pass on the system's, which are left-handed as one sees them. */
export function passAxes(beta: V3): V3[] { const X = unit(beta), Y = unit(cross(X, [0, 0, 1])); return [X, Y, cross(Y, X)]; }
/** The eye, so many seconds of its own clock after it was where the scene says. */
export function passEye(beta: V3, p: Pass, after: number): V3 { const v = Math.sqrt(dot(beta, beta)), unitS = PASS_SECONDS[p.what]; return unitS ? [p.eye[0] + after / unitS * v / Math.sqrt(1 - v * v), p.eye[1], p.eye[2]] : p.eye; }
/** Which way it is seen from the ship, on the system's axes. */
export function passWay(beta: V3, eye: V3, to: V3 = [0, 0, 0]): V3 { const a = passAxes(beta); return toShip(unit([0, 1, 2].map(i => a.reduce((t, x, k) => t + (to[k]! - eye[k]!) * x[i]!, 0))), beta).dir; }
/** The turn from looking one way to looking another, up staying up. */
export function passTurn(from: V3, to: V3): (v: V3) => V3 {
  const frame = (d: V3): V3[] => { const r = unit(cross(d, [0, 0, 1])); return [unit(d), r, cross(r, unit(d))]; }, a = frame(from), b = frame(to);
  return v => { const q = a.map(x => dot(x, v)); return [0, 1, 2].map(i => q[0]! * b[0]![i]! + q[1]! * b[1]![i]! + q[2]! * b[2]![i]!) as V3; };
}
