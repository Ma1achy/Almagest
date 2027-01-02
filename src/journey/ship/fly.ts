import { atan2, cos as ca, sin as sa } from '../../core/math/det';
import { atTime, period, through, type Elements } from '../../core/physics/orbits/conic';
import { frameOf, type AnyPiece, type Burn, type Coast, type Ground, type Six } from './record';
import type { System } from '../worlds/system';
import type { Kick, Route } from '../route/transfer';
import { add, asin, cross, dot, len, scale, sub, unit, type Vector3 } from '../../core/math/vec';

type MetresPerS2 = number;
type Seconds = number;
export interface Ship { push: MetresPerS2; least: Seconds }
export const SHIP: Ship = { push: 12, least: 20 };

export function burnTime(k: Kick, ship: Ship) {
  const r = len(k.r), slow = Math.sqrt(r * r * r / k.after.mu);
  return Math.min(Math.max(k.dv / ship.push, ship.least), 0.35 * slow);
}
const coast = (frame: string, path: Elements, t0: number, t1: number, name: string): Coast => ({ kind: 'coast', frame, path, t0, t1, name });
const SAY: Record<Kick['why'], string> = { leave: 'Leaving burn', arrive: 'Braking burn', flyby: 'Burn at the closest point', plane: 'Turning the plane', change: 'Change of course', down: 'Down from orbit' };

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
export function join(list: AnyPiece[], k: Kick, until: number, name: string, ship = SHIP): AnyPiece[] {
  const last = list[list.length - 1] as Coast, T = burnTime(k, ship), a: Coast = { ...last, t1: k.at - T / 2 };
  return [...list.slice(0, -1), a, { kind: 'burn', frame: k.frame, t0: a.t1, t1: k.at + T / 2, before: k.before, after: k.after, at: k.at, dv: k.dv, by: 'engine', name: SAY[k.why] }, coast(k.frame, k.after, k.at + T / 2, until, name)];
}

function groundwise(sys: System, id: string, o: Elements, t: number) {
  const see = (x: number): Vector3 => { const g = sys.ground(id, x), at = atTime(o, x, frameOf(o)).r, middle = sys.middle(id, g), r = middle ? sub(at, middle) : at; return [dot(r, g.x), dot(r, g.y), dot(r, g.z)]; }, h = 1;
  const p = see(t), v = scale(sub(see(t + h), see(t - h)), 1 / (2 * h)), from = unit(p), ahead = unit(add(v, from, -dot(v, from))), side = cross(from, ahead);
  const three = (x: number): Vector3 => { const r = see(x), R = len(r); return [atan2(dot(r, ahead), dot(r, from)), asin(dot(r, side) / R), R - sys.riseM(id, scale(r, 1 / R))]; }, a = three(t - h), b = three(t), c = three(t + h);
  return { from, ahead, value: b, speed: scale(sub(c, a), 1 / (2 * h)), push: scale(add(add(c, a), b, -2), 1 / (h * h)) };
}
const AIMS = 6, LOOKS = 48;
function leastOver(sys: System, id: string, path: Elements, fromS: number): number {
  const w = sys.get(id), half = period(path) / 2, axes = frameOf(path);
  let least = Infinity;
  for (let i = 0; i <= LOOKS; i++) {
    const t = fromS + half * i / LOOKS, g = sys.ground(id, t), { r } = atTime(path, t, axes), R = len(r);
    least = Math.min(least, R - w.radius - sys.riseM(id, [dot(r, g.x) / R, dot(r, g.y) / R, dot(r, g.z) / R]));
  }
  return least;
}

export interface Landing { pieces: AnyPiece[]; dv: number; lat: number; lon: number; t: number }
export function land(sys: System, id: string, orbit: Elements, at: number, low: number, end: number, ship = SHIP, brake = 3): Landing & { pieces: [...AnyPiece[], Ground] } {
  const w = sys.get(id), s = atTime(orbit, at), R = len(s.r);
  // source: OURS, the fall is aimed so that it comes no lower than this over the figure anywhere on its way
  const fallTo = (Q: number) => through(w.mu, { r: s.r, v: scale(unit(s.v), Math.sqrt(2 * w.mu * Q / (R * (R + Q)))) }, at);
  let Q = w.radius + low;
  if (w.datum) for (let n = 0; n < AIMS; n++) Q += low - leastOver(sys, id, fallTo(Q), at);
  const v = Math.sqrt(2 * w.mu * Q / (R * (R + Q)));
  const fall = fallTo(Q), T = period(fall) / 2, k: Kick = { frame: id, at, r: s.r, dv: len(s.v) - v, before: orbit, after: fall, why: 'down' };
  const t0 = at + T * 0.94, g = groundwise(sys, id, fall, t0), vh = g.speed[0] * g.value[2], D = Math.max(vh / brake, Math.sqrt(low / brake) * 4);
  const a = g.speed[0] * D * 0.5, p = add(scale(g.from, ca(a)), g.ahead, sa(a));
  const on: Six = [g.value[0], g.speed[0], g.push[0], a, 0, 0], side: Six = [0, 0, g.push[1], 0, 0, 0], up: Six = [g.value[2], g.speed[2], g.push[2], w.radius + end, 0, 0];
  const last: Ground = { kind: 'ground', frame: id, t0, t1: t0 + D, from: g.from, ahead: g.ahead, along: on, side, up, name: `Down to ${w.name}` };
  const list = join([coast(id, orbit, at - 1e6, at, '')], k, t0, 'Falling towards the ground', ship).slice(1);
  const pieces: [...AnyPiece[], Ground] = [...list, last];
  return { pieces, dv: k.dv + vh + Math.sqrt(2 * w.mu / (w.radius * w.radius) * low), lat: asin(p[2]), lon: atan2(p[1], p[0]), t: t0 + D };
}
export function rise(sys: System, id: string, orbit: Elements, at: number, start: number, brake = 5): Landing {
  const w = sys.get(id), g = groundwise(sys, id, orbit, at), vh = g.speed[0] * g.value[2], D = Math.max(vh / brake, 120), a = -g.speed[0] * D * 0.5;
  const p: Ground = { kind: 'ground', frame: id, t0: at - D, t1: at, from: g.from, ahead: g.ahead, along: [a, 0, 0, 0, g.speed[0], g.push[0]], side: [0, 0, 0, 0, 0, g.push[1]], up: [w.radius + start, 0, 0, g.value[2], g.speed[2], g.push[2]], name: `Up from ${w.name}` };
  const d = add(scale(g.from, ca(a)), g.ahead, sa(a));
  return { pieces: [p], dv: vh + Math.sqrt(2 * w.mu / w.radius) * 0.1, lat: asin(d[2]), lon: atan2(d[1], d[0]), t: at - D };
}
export function above(
  sys: System, id: string, latRad: number, lonRad: number, headingRad: number, heightM: number, atS: number, brake = 5,
): Elements {
  const w = sys.get(id), g = sys.ground(id, atS), q = w.radius + heightM, v = Math.sqrt(w.mu / q), cl = ca(latRad);
  const S = add(add(scale(g.x, cl * ca(lonRad)), g.y, cl * sa(lonRad)), g.z, sa(latRad));
  const E = unit(cross(g.z, S)), N = cross(S, E), H = add(scale(E, ca(headingRad)), N, sa(headingRad));
  let vr = v, r: Vector3 = S, u: Vector3 = H;
  for (let i = 0; i < 8; i++) {
    const A = vr / q * Math.max(vr / brake, 120) * 0.5;
    r = add(scale(S, ca(A)), H, sa(A));
    u = add(scale(S, -sa(A)), H, ca(A));
    const G = cross(g.w, scale(r, q)), b = dot(u, G);
    vr = -b + Math.sqrt(Math.max(0, b * b + v * v - dot(G, G)));
  }
  return through(w.mu, { r: scale(r, q), v: add(scale(u, vr), cross(g.w, scale(r, q))) }, atS);
}

