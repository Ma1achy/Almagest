/** Ways from where one is to another world of the system, or down to its ground, with the pace of the clock and where the eye looks on the way. */
import { written, type Moment } from '../universe/clock';
import type { StarSystem } from '../universe/systems/record';
import { events, sight, walk } from './events';
import { land, pieces } from './fly';
import { obstacles } from './clear';
import { gazeAt, paceAt, seenFrom, span, stateAt, thrust, watch, type AnyPiece, type Burn, type Journey, type Place } from './record';
import { transfer, type Route } from './transfer';
import { period, through } from './conic';
import { rootOf, systemOf } from './worlds';
import type { System } from './system';
import { add, asin, clamp, cross, dot, ease, facing, len, PI, qangle, qdot, rotate, scale, slerp, sub, unit, type Quat, type V3 } from './vec';

export interface Way { name: string; journey: Journey; /** The worlds as the journey sees them. */ sys: System; /** Seconds one watches. */ watch: number; /** Seconds of the worlds' clock. */ lasts: number; /** Seconds until it is time to leave. */ wait: number }
export interface Moment3 { /** m from the middle of the system, and the way there; the record's axes. */ at: V3; look: V3; up: V3; /** Of the worlds' clock since the start, and seconds of it in one watched. */ t: number; rate: number; /** m/s in the frame of its piece. */ speed: number; piece: AnyPiece; burn: { push: number; done: number } | null }

/** How fast what is seen changes: the least distance to a world over the speed past it. The clock runs with it, so near things pass slowly and empty space quickly. */
function change(sys: System, list: AnyPiece[], t: number, solid: string[]) {
  const s = sight(sys, list, t, solid); let least = Infinity;
  for (const x of s.to.values()) least = Math.min(least, x.d / Math.max(1, len(x.v)));
  return least;
}
const STEPS = 160;
function timing(sys: System, list: AnyPiece[], seconds: number, solid: string[]): { step: number; rates: number[] } {
  const [a, b] = [list[0]!.t0, list[list.length - 1]!.t1], T = [a], U = [0]; let t = a, u = 0;
  for (let i = 0; t < b && i < 2000; i++) { const c = change(sys, list, t, solid), d = Math.min(b - t, Math.max((b - a) / 1500, c * .1)); u += d / Math.max(1, c); t += d; T.push(t); U.push(u); }
  // The first and last moments pass slowly: one leaves and comes to rest.
  const step = seconds / STEPS, rates: number[] = []; let k = 0;
  const at = (x: number) => { const want = clamp(x, 0, 1) * u; while (k > 0 && U[k]! > want) k--; while (k < U.length - 2 && U[k + 1]! < want) k++; return T[k]! + (T[k + 1]! - T[k]!) * (want - U[k]!) / Math.max(1e-30, U[k + 1]! - U[k]!); };
  const soft = (x: number) => { const e = .06, y = clamp(x, 0, 1); return (y < e ? y * y / (2 * e) : y > 1 - e ? 1 - e - (1 - y) * (1 - y) / (2 * e) : y - e / 2) / (1 - e); };
  for (let i = -1; i <= STEPS + 1; i++) rates.push(Math.max(0, (at(soft((i + .5) / STEPS)) - at(soft((i - .5) / STEPS))) / step));
  const pace = { step, rates }, whole = paceAt({ pace, pieces: list }, seconds).t - a, fix = (b - a) / whole;
  return { step, rates: rates.map(r => r * fix) };
}
/** Looks along the world left behind at first, then towards the goal, and past the goal's middle when it is large. */
function looks(j: Pick<Journey, 'pieces' | 'pace'>, sys: System, from: string | null, to: string, down: boolean): { step: number; at: Quat[]; lens: number[] } {
  const n = 80, W = watch(j), step = W / n, at: Quat[] = []; let last: V3 | null = null;
  for (let i = -1; i <= n + 1; i++) {
    const u = clamp(i * step, 0, W), t = paceAt(j, u).t, goal = seenFrom(j, to, t, sys), k = u / W, r = goal.r, d = len(r), out = unit(r), R = sys.get(to).radius;
    let look = scale(out, -1), up: V3 = sys.get(to).pole;
    // Near a world its limb stands across the picture, not its middle in the centre.
    const wide = asin(clamp(R / d, 0, 1)), aside = clamp(wide - .35, 0, 1.2), way = unit(add(goal.v, out, -dot(goal.v, out)));
    if (len(goal.v) > 0 && aside > 0) look = unit(add(scale(look, Math.cos(aside)), way, Math.sin(aside)));
    if (down) { const e = ease((k - .55) / .4); look = unit(add(look, way, e * .9)); up = out; }
    if (from && from !== to) { const s = seenFrom(j, from, t, sys), o = unit(s.r), w = unit(add(s.v, o, -dot(s.v, o))), e = 1 - ease((k - .1) / .22); if (e > 0) { look = unit(add(scale(look, 1 - e), unit(add(w, o, -.45)), e)); up = unit(add(scale(up, 1 - e), o, e)); } }
    if (Math.abs(dot(unit(up), look)) > .98) up = last ?? [look[1], -look[0], look[2]]; else last = up;
    const q = facing(look, up); if (at.length && qdot(q, at[at.length - 1]!) < 0) for (let c = 0; c < 4; c++) q[c] = -q[c]!; at.push(q);
  }
  // No quicker than a head turns: where two moments lie too far apart, the turn is shared with those beside it.
  for (let k = 0; k < 400; k++) { let still = true; for (let i = 1; i < at.length - 1; i++) if (Math.max(qangle(at[i - 1]!, at[i]!), qangle(at[i]!, at[i + 1]!)) > .16) { at[i] = slerp(at[i - 1]!, at[i + 1]!, .5); still = false; } if (still) break; }
  for (let i = 1; i < at.length; i++) if (qdot(at[i]!, at[i - 1]!) < 0) at[i] = at[i]!.map(c => -c) as Quat;
  return { step, at, lens: at.map(() => .7) };
}
function made(sys: System, s: StarSystem, start: Moment, list: AnyPiece[], kind: string, seconds: number, from: Place, to: Place, dv: number, down = false): Journey {
  const solid = [...sys.worlds.values()].filter(w => w.kind !== 'middle').map(w => w.id), pace = timing(sys, list, seconds, solid), gaze = looks({ pieces: list, pace }, sys, from.world, to.world, down);
  return { version: 1, system: String(s.spec.seed), start: written(start), from, to, kind, worlds: 'true', dv, budget: null, pieces: list, events: [], pace, gaze };
}
/** What happens on the way; worked out for the way one takes. */
export function told(w: Way) { if (!w.journey.events.length) w.journey.events = events(w.sys, w.journey.pieces, walk(w.sys, w.journey.pieces)); return w.journey.events; }

const KINDS = [['Direct', 20, [.35, .75], 0], ['Scenic', 60, [.8, 1.35], 0], ['Slow', 45, [1.35, 2.1], 0], ['Hohmann', 40, [.85, 1.15], 1]] as const;
/** The ways from an orbit round `from` to one round `to`. `high`: how far the eye is from the middle of the world it leaves, m. */
export function ways(s: StarSystem, now: Moment, from: string, high: number, to: string): Way[] {
  const first = systemOf(s, now); if (from === to || !first.worlds.has(from) || !first.worlds.has(to)) return [];
  const top = first.common(from, to), A = first.get(from), B = first.get(to), reach = (w: typeof A) => Math.min(w.reach, w.radius * 4e3) * .2;
  const near = (w: typeof A, q: number) => clamp(q, first.clear(w.id) * 1.05, Math.max(first.clear(w.id) * 1.06, reach(w)));
  const q = near(A, high), Q = near(B, (B.rings?.length ? B.rings[B.rings.length - 1]!.outer * 1.15 : B.radius * 2.6));
  const far = (id: string, own: number) => id === top ? own : len(first.from(top, id, 0).r), r = [far(from, q), far(to, Q)] as const, mu = first.get(top).mu, half = PI * Math.sqrt(((r[0] + r[1]) / 2) ** 3 / mu);
  // The turn after which the two stand to one another as now.
  const rate = (id: string, own: number) => Math.sqrt(mu / far(id, own) ** 3), again = from === top || to === top ? 0 : Math.min(half * 12, 2 * PI / Math.max(1e-30, Math.abs(rate(from, q) - rate(to, Q))));
  const lead = .12 * 2 * PI * Math.sqrt(q ** 3 / A.mu), n = cross(first.from(top, from === top ? to : from, 0).r, first.from(top, from === top ? to : from, 0).v), pole = len(n) > 0 ? unit(n) : A.pole, out: Way[] = [];
  for (const [name, seconds, [a, b], later] of KINDS) {
    let best: { r: Route; wait: number } | null = null;
    for (let w = 0; w < (later && again ? 12 : 1); w++) for (let i = 0; i < 6; i++) {
      const wait = later ? again * w / 12 : 0, T = half * (a + (b - a) * i / 5), way = transfer(first, { from: { world: from, q, pole: A.pole }, to: { world: to, q: Q, pole: B.pole }, leave: lead + wait, arrive: lead + wait + T, pole });
      if (way && Number.isFinite(way.dv) && way.miss < 1e4 && (!best || way.dv < best.r.dv)) best = { r: way, wait };
    }
    if (!best) continue;
    const turn = (x: number, m: number) => 2 * PI * Math.sqrt(x ** 3 / m), list = pieces(first, best.r, lead, .2 * turn(Q, B.mu));
    if (obstacles(first, list, { rings: true }).some(h => h.room < 0)) continue;
    const j = made(first, s, now, list, name.toLowerCase(), seconds, { world: from, how: 'orbit', height: q - A.radius }, { world: to, how: 'orbit', height: Q - B.radius }, best.r.dv), [t0, t1] = span(j);
    out.push({ name, journey: j, sys: first, watch: seconds, lasts: t1 - t0, wait: Math.max(0, best.wait) });
  }
  return out;
}
/** Down to the ground from where the eye is, r from the middle of the world: a round orbit, a burn, a fall and one powered curve. It ends where the sun stands low. */
export function down(s: StarSystem, now: Moment, id: string, r: V3, ground: (lat: number, lon: number) => number, eyes: number): (Way & { lat: number; lon: number }) | null {
  const sys = systemOf(s, now), w = sys.get(id); if (w.kind === 'star' || w.kind === 'giant') return null;
  const q = Math.max(len(r), sys.clear(id) * 1.02), u = unit(r), side = cross(w.pole, u), go = len(side) > 1e-3 ? unit(side) : unit(cross(u, [1, 0, 0])), orbit = through(w.mu, { r: scale(u, q), v: scale(go, Math.sqrt(w.mu / q)) }, 0), T = period(orbit), low = Math.min(15000, w.radius * .01);
  let best: ReturnType<typeof land> | null = null, score = -Infinity;
  for (let i = 2; i <= 16; i++) {
    const l = land(sys, id, orbit, T * i / 16, low, eyes), spot = unit(sys.spot(id, l.lat, l.lon, 0, l.t).r), sun = sys.stars()[0], high = sun ? dot(spot, unit(sub(sys.from(id, sun.id, l.t).r, scale(spot, w.radius)))) : 1, good = -Math.abs(high - .35) - i * .004;
    if (good > score) { score = good; best = l; }
  }
  if (!best) return null;
  // The site follows from the moment of the burn: once more, now down to the height of the ground there.
  const l = land(sys, id, orbit, (best.pieces[0] as Burn).at, low, ground(best.lat, best.lon) + eyes), t1 = l.pieces[0]!.t0;
  const list: AnyPiece[] = [...(t1 > 0 ? [{ kind: 'coast', frame: id, path: orbit, t0: 0, t1, name: `Round ${w.name}` } as AnyPiece] : []), ...l.pieces];
  const j = made(sys, s, now, list, 'down', 45, { world: id, how: 'orbit', height: q - w.radius }, { world: id, how: 'ground', lat: l.lat, lon: l.lon }, l.dv, true), [a, b] = span(j);
  return { name: 'Down', journey: j, sys, watch: 45, lasts: b - a, wait: 0, lat: l.lat, lon: l.lon };
}
/** Everything about one watched second of a way. */
export function during(w: Way, u: number): Moment3 {
  const j = w.journey, { t, rate } = paceAt(j, clamp(u, 0, watch(j))), root = rootOf(w.sys), s = seenFrom(j, root, t, w.sys), own = stateAt(j, t, w.sys), { q } = gazeAt(j.gaze, u), piece = j.pieces.find(p => t < p.t1) ?? j.pieces[j.pieces.length - 1]!;
  return { at: s.r, look: rotate(q, [0, 0, -1]), up: rotate(q, [0, 1, 0]), t, rate, speed: len(own.v), piece, burn: piece.kind === 'burn' ? thrust(piece as Burn, t) : null };
}
/** The whole way as places from the middle of `about`, each at its own time; or what is left of it from `from` on, s. */
export function line(w: Way, about: string, points = 160, from = -Infinity): V3[] { const [start, b] = span(w.journey), a = Math.min(b, Math.max(start, from)); return Array.from({ length: points + 1 }, (_, i) => seenFrom(w.journey, about, a + (b - a) * i / points, w.sys).r); }
