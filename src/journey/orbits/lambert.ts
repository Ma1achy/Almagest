// The conic between two places in a given time (Lambert's problem), in Izzo's variables x and lambda (2015, "Revisiting Lambert's
// problem"), our own code. The time falls steadily with x when there is no whole turn, so a bracket with Newton steps inside it
// cannot fail; with whole turns there is a shortest time and one answer on each side of it.
import { atan2, asinh, cross, dot, len, PI, scale, sub, unit, add, type V3 } from './vec';

/** Time in units of sqrt(s^3 / 2 mu) for a path of shape x. */
function time(x: number, l: number, turns: number): number {
  const w = (1 - x) * (1 + x), y = Math.sqrt(1 - l * l * w);
  if (turns === 0 && Math.abs(x - 1) < 0.1) {                    // near a parabola: Battin's series
    const h = y - l * x, z = (1 - l - x * h) / 2; let s = 1, k = 1;
    for (let i = 0; i < 60; i++) { k *= (3 + i) * (1 + i) / ((2.5 + i) * (i + 1)) * z; s += k; if (Math.abs(k) < 1e-17) break; }
    return (h * h * h * 4 / 3 * s + 4 * l * h) / 2;
  }
  const f = Math.sqrt(Math.abs(w)) * (y - l * x), psi = w > 0 ? atan2(f, x * y + l * w) : asinh(f);
  return ((psi + turns * PI) / Math.sqrt(Math.abs(w)) - x + l * y) / w;
}
function slope(x: number, l: number, turns: number, T: number) {
  const w = (1 - x) * (1 + x);
  if (Math.abs(w) < 0.02) { const h = 1e-4; return (time(x + h, l, turns) - time(x - h, l, turns)) / (2 * h); }
  return (3 * T * x - 2 + 2 * l * l * l * x / Math.sqrt(1 - l * l * w)) / w;
}
/** x in (a, b) where the time is T; `down`: the time falls with x there. */
function find(l: number, turns: number, T: number, a: number, b: number, down: boolean): number {
  let x = (a + b) / 2;
  for (let i = 0; i < 80; i++) {
    const v = time(x, l, turns);
    if ((v > T) === down) a = x; else b = x;
    let n = x - (v - T) / slope(x, l, turns, v);
    if (!(n > a && n < b)) n = (a + b) / 2;
    if (Math.abs(n - x) < 1e-15 * (1 + Math.abs(x))) return n;
    x = n;
  }
  return x;
}
/**
 * Speeds at r1 and r2 for a flight of `dt` seconds. `pole`: the side to go round on (the turn is right-handed about the pole of the path
 * nearest to it); it also gives the plane when the places are opposite. `turns`: whole turns first; `slow` picks the longer-axis
 * answer of the two. Null if there is no such path.
 */
export function lambert(mu: number, r1: V3, r2: V3, dt: number, pole: V3, turns = 0, slow = false): [V3, V3] | null {
  const R1 = len(r1), R2 = len(r2), c = len(sub(r2, r1)), s = (R1 + R2 + c) / 2;
  if (!(dt > 0) || !(c > 0)) return null;
  let n = cross(r1, r2);
  if (len(n) < 1e-9 * R1 * R2) n = add(pole, r1, -dot(pole, r1) / (R1 * R1)); else if (dot(n, pole) < 0) n = scale(n, -1);
  n = unit(n); if (len(n) === 0) return null;
  const far = dot(cross(r1, r2), n) < 0, l = (far ? -1 : 1) * Math.sqrt(Math.max(0, 1 - c / s)), T = dt * Math.sqrt(2 * mu / (s * s * s));
  let x: number;
  if (turns === 0) {
    let b = 1; while (time(b, l, 0) > T) { b = 2 * b + 1; if (b > 1e9) return null; }
    x = find(l, 0, T, -1, b, true);
  } else {
    let a = -1, b = 1;                                           // the shortest time with this many turns
    for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (slope(m, l, turns, time(m, l, turns)) < 0) a = m; else b = m; }
    const m = (a + b) / 2; if (time(m, l, turns) > T) return null;
    x = slow ? find(l, turns, T, m, 1, false) : find(l, turns, T, -1, m, true);
  }
  const y = Math.sqrt(1 - l * l * (1 - x * x)), g = Math.sqrt(mu * s / 2), p = (R1 - R2) / c, q = Math.sqrt(Math.max(0, 1 - p * p));
  const u1 = scale(r1, 1 / R1), u2 = scale(r2, 1 / R2), k = g * q * (y + l * x);
  return [add(scale(u1, g * (l * y - x - p * (l * y + x)) / R1), cross(n, u1), k / R1), add(scale(u2, -g * (l * y - x + p * (l * y + x)) / R2), cross(n, u2), k / R2)];
}
