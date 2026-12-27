// From a route (conics and kicks) to pieces that can be ridden: kicks become burns of some length, waiting orbits are put before and
// after, and the way up from or down to the ground is joined on without a break.
import { cos as ca, sin as sa } from '../universe/det';
import { atTime, period, through, type Elements } from './orbits/conic';
import { frameOf, type AnyPiece, type Burn, type Coast, type Ground, type Six } from './record';
import type { System } from './system';
import type { Kick, Route } from './orbits/transfer';
import { add, asin, atan2, cross, dot, len, scale, sub, unit, type V3 } from './orbits/vec';

export interface Ship { /** Mean push while an engine works, m/s2. */ push: number; /** Shortest burn, s. */ least: number }
export const SHIP: Ship = { push: 12, least: 20 };

/** How long a kick takes as a burn: by the ship's push, but never more than a small part of the turn it is made on. */
export function burnTime(k: Kick, ship: Ship) {
  const r = len(k.r), slow = Math.sqrt(r * r * r / k.after.mu);
  return Math.min(Math.max(k.dv / ship.push, ship.least), 0.35 * slow);
}
const coast = (frame: string, path: Elements, t0: number, t1: number, name: string): Coast => ({ kind: 'coast', frame, path, t0, t1, name });
const SAY: Record<Kick['why'], string> = { leave: 'Leaving burn', arrive: 'Braking burn', flyby: 'Burn at the closest point', plane: 'Turning the plane', change: 'Change of course', down: 'Down from orbit' };

/** Pieces of a route, with `wait` seconds of the first orbit before it and `stay` of the last one after. */
export function pieces(sys: System, r: Route, wait: number, stay: number, ship = SHIP): AnyPiece[] {
  const out: AnyPiece[] = [], first = r.kicks[0], last = r.kicks[r.kicks.length - 1], T0 = r.legs[0]!.t0, T1 = r.legs[r.legs.length - 1]!.t1;
  const legs = r.legs.map(l => coast(l.frame, l.path, l.t0, l.t1, `Coast at ${sys.get(l.frame).name}`));
  if (first && Math.abs(first.at - T0) < 1e-3 && wait > 0) legs.unshift(coast(first.frame, first.before, T0 - wait, T0, `Round ${sys.get(first.frame).name}`));
  if (last && Math.abs(last.at - T1) < 1e-3 && stay > 0) legs.push(coast(last.frame, last.after, T1, T1 + stay, `Round ${sys.get(last.frame).name}`));
  for (let i = 0; i < legs.length; i++) {
    const a = legs[i]!, b = legs[i + 1]; out.push(a);
    if (!b || a.frame !== b.frame) continue;
    const k = r.kicks.find(x => Math.abs(x.at - b.t0) < 1e-3 && x.frame === a.frame);
    const at = b.t0, gap = sub(atTime(b.path, at).r, atTime(a.path, at).r), dv = k?.dv ?? 0;
    const T = Math.min(k ? burnTime(k, ship) : ship.least, 0.8 * (a.t1 - a.t0), 0.8 * (b.t1 - b.t0));
    const burn: Burn = { kind: 'burn', frame: a.frame, t0: at - T / 2, t1: at + T / 2, before: a.path, after: b.path, at, dv, by: 'engine', name: k ? SAY[k.why] : 'Trim' };
    if (len(gap) > 0) burn.gap = gap;
    a.t1 = burn.t0; b.t0 = burn.t1; out.push(burn);
  }
  return out;
}
/** Leave the last orbit (a coast) for another conic at `at`. */
export function join(list: AnyPiece[], k: Kick, until: number, name: string, ship = SHIP): AnyPiece[] {
  const last = list[list.length - 1] as Coast, T = burnTime(k, ship), a: Coast = { ...last, t1: k.at - T / 2 };
  return [...list.slice(0, -1), a, { kind: 'burn', frame: k.frame, t0: a.t1, t1: k.at + T / 2, before: k.before, after: k.after, at: k.at, dv: k.dv, by: 'engine', name: SAY[k.why] }, coast(k.frame, k.after, k.at + T / 2, until, name)];
}

/** Angle on, angle aside and distance out of a free path as the turning ground sees them, with their speeds and pushes, at t. */
function groundwise(sys: System, id: string, o: Elements, t: number) {
  const see = (x: number): V3 => { const g = sys.ground(id, x), r = atTime(o, x, frameOf(o)).r; return [dot(r, g.x), dot(r, g.y), dot(r, g.z)]; }, h = 1;
  const p = see(t), v = scale(sub(see(t + h), see(t - h)), 1 / (2 * h)), from = unit(p), ahead = unit(add(v, from, -dot(v, from))), side = cross(from, ahead);
  const three = (x: number): V3 => { const r = see(x), R = len(r); return [atan2(dot(r, ahead), dot(r, from)), asin(dot(r, side) / R), R]; }, a = three(t - h), b = three(t), c = three(t + h);
  return { from, ahead, value: b, speed: scale(sub(c, a), 1 / (2 * h)), push: scale(add(add(c, a), b, -2), 1 / (h * h)) };
}
export interface Landing { pieces: AnyPiece[]; dv: number; lat: number; lon: number; t: number }
/**
 * From a round orbit down to the ground: a small burn half a turn ahead, a long fall to `low` metres, then one powered curve that kills all speed over
 * the site. `at`: time of the first burn. `end`: height of the eye above the radius at rest. The site follows from the time.
 */
export function land(sys: System, id: string, orbit: Elements, at: number, low: number, end: number, ship = SHIP, brake = 3): Landing {
  const w = sys.get(id), Q = w.radius + low, s = atTime(orbit, at), R = len(s.r), v = Math.sqrt(2 * w.mu * Q / (R * (R + Q)));
  const fall = through(w.mu, { r: s.r, v: scale(unit(s.v), v) }, at), T = period(fall) / 2, k: Kick = { frame: id, at, r: s.r, dv: len(s.v) - v, before: orbit, after: fall, why: 'down' };
  const t0 = at + T * 0.94, g = groundwise(sys, id, fall, t0), vh = g.speed[0] * g.value[2], D = Math.max(vh / brake, Math.sqrt(low / brake) * 4);
  const on: Six = [g.value[0], g.speed[0], g.push[0], g.speed[0] * D * 0.5, 0, 0], side: Six = [0, 0, g.push[1], 0, 0, 0], up: Six = [g.value[2], g.speed[2], g.push[2], w.radius + end, 0, 0];
  const last: Ground = { kind: 'ground', frame: id, t0, t1: t0 + D, from: g.from, ahead: g.ahead, along: on, side, up, name: `Down to ${w.name}` };
  const list = join([coast(id, orbit, at - 1e6, at, '')], k, t0, 'Falling towards the ground', ship).slice(1), a = on[3], p = add(scale(g.from, ca(a)), g.ahead, sa(a));
  return { pieces: [...list, last], dv: k.dv + vh + Math.sqrt(2 * w.mu / (w.radius * w.radius) * low), lat: asin(p[2]), lon: atan2(p[1], p[0]), t: t0 + D };
}
/** From rest on the ground up into an orbit, reaching it at `at`. The site follows from the orbit and the time. */
export function rise(sys: System, id: string, orbit: Elements, at: number, start: number, brake = 5): Landing {
  const w = sys.get(id), g = groundwise(sys, id, orbit, at), vh = g.speed[0] * g.value[2], D = Math.max(vh / brake, 120), a = -g.speed[0] * D * 0.5;
  const p: Ground = { kind: 'ground', frame: id, t0: at - D, t1: at, from: g.from, ahead: g.ahead, along: [a, 0, 0, 0, g.speed[0], g.push[0]], side: [0, 0, 0, 0, 0, g.push[1]], up: [w.radius + start, 0, 0, g.value[2], g.speed[2], g.push[2]], name: `Up from ${w.name}` };
  const d = add(scale(g.from, ca(a)), g.ahead, sa(a));
  return { pieces: [p], dv: vh + Math.sqrt(2 * w.mu / w.radius) * 0.1, lat: asin(d[2]), lon: atan2(d[1], d[0]), t: at - D };
}
/** The round orbit that a rise from a given site ends in at `at`, heading `heading` radians from east towards north. */
export function above(sys: System, id: string, lat: number, lon: number, heading: number, height: number, at: number, brake = 5): Elements {
  const w = sys.get(id), g = sys.ground(id, at), q = w.radius + height, v = Math.sqrt(w.mu / q), cl = ca(lat), S = add(add(scale(g.x, cl * ca(lon)), g.y, cl * sa(lon)), g.z, sa(lat));
  const E = unit(cross(g.z, S)), N = cross(S, E), H = add(scale(E, ca(heading)), N, sa(heading)); let vr = v, r: V3 = S, u: V3 = H;
  for (let i = 0; i < 8; i++) {                                 // the ground's own speed helps or hinders: find the speed over ground
    const A = vr / q * Math.max(vr / brake, 120) * 0.5; r = add(scale(S, ca(A)), H, sa(A)); u = add(scale(S, -sa(A)), H, ca(A));
    const G = cross(g.w, scale(r, q)), b = dot(u, G); vr = -b + Math.sqrt(Math.max(0, b * b + v * v - dot(G, G)));
  }
  return through(w.mu, { r: scale(r, q), v: add(scale(u, vr), cross(g.w, scale(r, q))) }, at);
}

