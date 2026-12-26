/** Flights of the eye from one place to another, as functions of how far along they are, and turning about a thing. */
export type V3 = [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const n = len(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `v` turned about the unit axis `k`. */
export function turned(v: V3, k: V3, angle: number): V3 {
  const c = Math.cos(angle), s = Math.sin(angle), x = cross(k, v), d = dot(k, v) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}
/** The picture's right, its down and the way back, as the camera's matrix has them. */
export type Rows = [V3, V3, V3];
export interface Pose { at: V3; rows: Rows }
/** Towards `look`, upright by `up` as far as that goes. */
export function facing(look: V3, up: V3): Rows {
  const back = unit(add([0, 0, 0], unit(look), -1));
  let right = cross(back, up);
  if (len(right) < 1e-6 * (len(up) || 1)) right = cross(back, Math.abs(back[2]) < .9 ? [0, 0, 1] : [1, 0, 0]);
  right = unit(right);
  return [right, cross(back, right), back];
}
/** From one set of axes to another by the shortest turn. */
export function between(a: Rows, b: Rows, t: number): Rows {
  // R = Bt A takes b's axes to a's; its axis and angle, taken by the share still to go.
  const m = [0, 1, 2].map(i => [0, 1, 2].map(j => a[0][i]! * b[0][j]! + a[1][i]! * b[1][j]! + a[2][i]! * b[2][j]!));
  const trace = m[0]![0]! + m[1]![1]! + m[2]![2]!, angle = Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
  if (angle < 1e-9) return b;
  let axis: V3 = [m[2]![1]! - m[1]![2]!, m[0]![2]! - m[2]![0]!, m[1]![0]! - m[0]![1]!];
  if (len(axis) < 1e-7) {
    // Half a turn: any axis the matrix leaves alone.
    const d = [0, 1, 2].map(i => Math.sqrt(Math.max(0, (m[i]![i]! + 1) / 2))), k = d.indexOf(Math.max(...d));
    axis = [0, 1, 2].map(i => i === k ? d[k]! : (m[i]![k]! + m[k]![i]!) / 4 / (d[k]! || 1)) as V3;
  }
  axis = unit(axis);
  const rest = angle * (1 - t);
  return b.map(r => turned(r, axis, rest)) as Rows;
}
/** Which way round the picture's axes go. */
export const hand = (r: Rows) => dot(cross(r[0], r[1]), r[2]) > 0 ? 1 : -1;
/** The same gaze with a share of the way to level under `up`. */
export function upright(r: Rows, up: V3, share: number): Rows {
  const ahead: V3 = [-r[2][0], -r[2][1], -r[2][2]], level = facing(ahead, up), right = unit(add(r[0], add(level[0], r[0], -1), share));
  return facing(ahead, unit(cross(right, r[2])));
}
/** Where a drag turns the eyes in a star system, radians: about `up`, then about the picture's right. Near a world (`level` above 0) the horizon comes level. */
export function looked(r: Rows, yaw: number, pitch: number, up: V3, level: number): Rows {
  // The scene's axes are left-handed: to the right is the other way round.
  let rows = r.map(v => turned(v, up, yaw * hand(r))) as Rows;
  rows = rows.map(v => turned(v, rows[0], pitch * hand(r))) as Rows;
  return level && Math.abs(dot(rows[2], up)) < .995 ? upright(rows, up, level) : rows;
}
export const smooth = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (10 - 15 * t + 6 * t * t); };

/** Share of a world's radius over which none of its mountains stands. */
const LOW = .01;
export interface Flight { seconds: number; at(u: number): Pose }
/**
 * About one ball: the height over it changes by equal ratios, so a flight from a galaxy's edge to the ground takes no longer than its
 * number of zeros. It looks at the ball on the way and lets go of that look at both ends. Sideways it goes only high up: low over a world the heights of the ground are not known to
 * it, and it would fly through its mountains.
 */
export function flight(from: Pose, to: Pose, ball: { centre: V3; radius: number }, least = 0): Flight {
  const a = add(from.at, ball.centre, -1), b = add(to.at, ball.centre, -1), ra = len(a), rb = len(b), tiny = Math.max(least, 1e-9 * ball.radius) || 1e-30;
  const ha = Math.max(tiny, ra - ball.radius), hb = Math.max(tiny, rb - ball.radius), ua = ra ? unit(a) : unit(b), ub = rb ? unit(b) : ua;
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(ua, ub)))), side = cross(ua, ub), axis = len(side) > 1e-9 ? unit(side) : unit(cross(ua, Math.abs(ua[2]) < .9 ? [0, 0, 1] : [1, 0, 0]));
  const seconds = Math.min(16, Math.max(1.6, 1.2 + .95 * Math.abs(Math.log10(hb / ha)) + 1.6 * angle / Math.PI));
  const low = LOW * ball.radius, passes = (h: number) => Math.log(h / ha) / Math.log(hb / ha), first = ha < low && hb > ha ? Math.min(.75, passes(low)) : 0, last = hb < low && ha > hb ? Math.max(.25, passes(low)) : 1;
  const up = (rows: Rows): V3 => [-rows[1][0], -rows[1][1], -rows[1][2]];
  return { seconds, at(u) {
    if (u <= 0) return from;
    if (u >= 1) return to;
    const s = smooth(u), h = ha * (hb / ha) ** s, d = turned(ua, axis, angle * (first || last < 1 ? smooth((s - first) / (last - first)) : s)), rel: V3 = [d[0] * (ball.radius + h), d[1] * (ball.radius + h), d[2] * (ball.radius + h)];
    const lean = add(up(from.rows), add(up(to.rows), up(from.rows), -1), s), mid = facing([-rel[0], -rel[1], -rel[2]], lean);
    const rows = u < .35 ? between(from.rows, mid, smooth(u / .35)) : u > .6 ? between(mid, to.rows, smooth((u - .6) / .4)) : mid;
    return { at: add(ball.centre, rel), rows };
  } };
}
/**
 * A way down that from `u0` on is steered to another end: the place `up` over the same ball, looking as `rows`. It keeps the heights, over `radius`, and the time of the first way. It swings over while it is high and has
 * done so when its height is a sixteenth of the distance between the two ends, so that nobody slides along over the ground; the gaze turns about the upright with it.
 */
export function steered(way: Flight, u0: number, ball: { centre: V3; radius: number }, to: { up: V3; rows: Rows }): Flight {
  const end = way.at(1), a = unit(add(end.at, ball.centre, -1)), side = cross(a, to.up), sin = len(side), angle = Math.atan2(sin, dot(a, to.up)), axis = sin > 1e-12 ? unit(side) : a, over = (p: Pose) => Math.max(1e-3, len(add(p.at, ball.centre, -1)) - ball.radius);
  const h0 = over(way.at(u0)), low = Math.max(over(end) * 1.5, Math.min(h0 / 2, angle * ball.radius / 16)), span = Math.log(h0 / Math.min(low, h0 * .9));
  // The gazes at the two ends, laid flat, differ by a turn about the upright.
  const flat = (r: Rows) => { const g = add([0, 0, 0], r[2], -1); return add(g, to.up, -dot(g, to.up)); }, g0 = flat(end.rows.map(r => turned(r, axis, angle)) as Rows), g1 = flat(to.rows), yaw = Math.atan2(dot(cross(g0, g1), to.up), dot(g0, g1));
  return { seconds: way.seconds, at(u) {
    const p = way.at(u); if (u <= u0) return p; if (u >= 1) return { at: add(ball.centre, to.up, len(add(end.at, ball.centre, -1))), rows: to.rows };
    const w = smooth(Math.log(h0 / over(p)) / span), rel = turned(add(p.at, ball.centre, -1), axis, w * angle), up = unit(rel), rows = p.rows.map(r => turned(turned(r, axis, w * angle), up, w * yaw)) as Rows;
    return { at: add(ball.centre, rel), rows: u > .6 ? between(rows, to.rows, w * smooth((u - .6) / .4)) : rows };
  } };
}
/** Round `centre` by a drag: `yaw` about the picture's upright, `pitch` about its right. The rows turn along. */
export function round(p: Pose, centre: V3, yaw: number, pitch: number, zoom = 1, radius = 0, least = 0): Pose {
  const go = (v: V3) => turned(turned(v, p.rows[1], yaw), p.rows[0], pitch), rel = go(add(p.at, centre, -1)), d = len(rel) || 1;
  const h = Math.max(least, (d - radius) * zoom), k = (radius + h) / d;
  return { at: add(centre, [rel[0] * k, rel[1] * k, rel[2] * k]), rows: p.rows.map(r => unit(go(r))) as Rows };
}
