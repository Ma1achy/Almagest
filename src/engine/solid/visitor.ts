/**
 * A visitor: a pair of eyes that walks, swims and flies. All state is plain numbers, moved in steps of 1/120 s in the turning axes of the world
 * it is near; frames only choose where between two steps to look from (`view`). What is kept is the place of the EYE, in every way of moving, so
 * going from one to another never moves it: legs reach down from it and find the ground. Falls never hurt.
 */
import { cos, exp, sin } from '../../universe/det';
import type { Matter } from './ground';
import { SKIN, type Body, type Space, type Touch } from './space';
import { add, along, carry, clamp, cross, dot, flat, into, len, mul, outOf, sub, unit, type V3 } from './vec';

export const STEPS = 120, DT = 1 / STEPS;
/** The step a moment of a person's own time belongs to, from whole numbers (universe/clock.ts: 2^32 to a second). */
export const stepOf = (t: bigint): number => Number((t * BigInt(STEPS)) >> 32n);

/** The world as a place to be: beside its solids, what pulls and what hinders. */
export interface World {
  space: Space;
  /** At the sphere's radius, m s-2. */ gravity: number;
  /** Turn in radians a second about each axis of the ground. */ spin?: V3;
  /** Air at the ground, kg m-3. */ air?: number;
  /** Height of the eyes of someone standing, m; STAND when left out. */ eyes?: number;
  /** Things without a wall that slow a flight: cloud tops, a star's face, rings. `m`: the size of what is seen there. */
  veils?: { height?: number; ring?: { pole: V3; from: number; to: number }; m: number }[];
}
/** What a person asks for, one step. -1 to 1 where not said. */
export interface Wish {
  ahead: number; aside: number; /** up and down: flying, swimming */ rise: number;
  /** Turn of the look, radians in this step: right, and up. */ turn: number; tilt: number;
  run: boolean; jump: boolean; crouch: boolean;
  /** Change of way of moving. */ fly?: boolean; land?: boolean;
  /** Flight: times the usual speed; 1 when absent. */ haste?: number;
  /** Walking pace, m/s; natural gait when absent. */ pace?: number;
}
export const STILL: Wish = { ahead: 0, aside: 0, rise: 0, turn: 0, tilt: 0, run: false, jump: false, crouch: false };

export interface Settings {
  /** Look inside things. */ through: boolean;
  /** Movement of the head with the stride, 0 to 1. */ sway: number;
  /** Feet hold and hurry on tiny worlds as if they weighed a little more; false: as it would truly be. */ kind: boolean;
}
export const SETTINGS: Settings = { through: false, sway: 1, kind: true };

export interface Visitor {
  step: number;
  mode: 'walk' | 'fly';
  eye: V3; v: V3;
  /** Where it looks and which way is up in the picture. */ ahead: V3; top: V3;
  /** Eye over the feet, m. */ high: number;
  /** On its feet; asleep: standing still, and its numbers do not change at all. */ on: boolean; rest: boolean;
  /** What it stands on, and the way that faces. */ floor: V3; stands?: string; mover?: string;
  swims: boolean; under: boolean;
  /** Metres walked, for the stride; share of the sway in use. */ walked: number; pace: number;
  /** For the picture only: how far the eye still trails the true one along up, and the knees after a landing. */ lag: number; dip: number; dipV: number;
  /** Flying: the plane it must not run into, and the free room about it, eased. */ guard?: { n: V3; at: number }; room: number;
  /** Something the person should be told, once. */ tell?: string;
}

/** `FLOAT`: from the eye down to the end of the body that swims; `AFLOAT`: of the eye over the water, m. */
export const STAND = 1.65, CROUCH = 0.95, FLOAT = 0.55, AFLOAT = 0.1, WIDE = 0.28, BALL = 0.25;
const CROWN = 0.12, STEP_UP = 0.38, EARTH = 9.81;
const ease = (seconds: number) => 1 - exp(-DT / seconds);
const QUICK = ease(0.12), SLOW = ease(0.7), FAST = ease(0.25), WATER = ease(0.35), LAG = 1 - ease(0.075), ROOM = ease(0.12);

export function visitor(eye: V3, ahead: V3, mode: Visitor['mode'] = 'walk', step = 0): Visitor {
  const up = unit(eye), a = unit(ahead), f = flat(up, a);
  return { step, mode, eye: [...eye], v: [0, 0, 0], ahead: a, top: len(f) > 1e-6 ? unit(f) : unit(flat([0.31, 0.95, 0.02], a)), high: mode === 'walk' ? STAND : BALL, on: false, rest: false, floor: up, swims: false, under: false, walked: 0, pace: 0, lag: 0, dip: 0, dipV: 0, room: 1 };
}
/** The solid of a visitor: the lower ball's middle and the body from there up. */
export function bodyOf(s: Visitor, eye = s.eye, high = s.high): { p: V3; body: Body } {
  const up = unit(eye);
  if (s.mode === 'fly') return { p: eye, body: { r: BALL, tall: 0, up } };
  const r = Math.min(WIDE, (high + CROWN) / 2);
  return { p: along(eye, up, r - high), body: { r, tall: high + CROWN - 2 * r, up } };
}

/** Pace, m/s, walking and running, and the speed of a jump at this pull. */
export function gait(g: number, kind = true) {
  // Walking keeps the Froude number v^2 / (g leg) (Minetti 2001; Kram and others 1997). Over 1 g strength, not balance, is the limit (ours).
  const x = g / EARTH, heavy = x > 1 ? 1 / x : 1, walk = 1.4 * Math.sqrt(x) * heavy, run = 4.2 * Math.sqrt(Math.sqrt(x)) * heavy;
  // Legs push with twice the weight they have on Earth over 0.4 m (0.4 m high on Earth): what is left over their weight here lifts.
  const jump = Math.sqrt(2 * 0.4 * Math.max(2 * EARTH - g, 1.2));
  return { walk: kind ? Math.max(walk, 1.2) : walk, run: kind ? Math.max(run, 2.4) : run, jump };
}
/** Pull at a distance from the middle. */
export const pull = (w: World, r: number) => { const q = w.space.contents.relief.radiusM / r; return w.gravity * (q < 1 ? q * q : 1 / Math.max(q, 1)); };

/** Moves a body and slides it along what it meets: at most five turns. Gives what it touched. */
function slide(space: Space, s: Visitor, way: V3, touches: Touch[]): void {
  let rest = way;
  const first = way;
  for (let n = 0; n < 5; n++) {
    if (!(len(rest) > 1e-9)) return;
    const { p, body } = bodyOf(s), hit = space.sweep(p, rest, body);
    if (!hit) { s.eye = add(s.eye, rest); return; }
    // The point from the sweep, not the share of the way: exact however long the way was.
    s.eye = add(s.eye, sub(hit.at, p)); touches.push(hit);
    rest = mul(rest, 1 - hit.t);
    rest = flat(rest, hit.n);
    // Into a corner: along the edge both make, or not at all.
    for (const t of touches) if (t !== hit && dot(rest, t.n) < -1e-9) {
      const e = cross(t.n, hit.n), l = len(e); if (l < 1e-6) return;
      rest = mul(e, dot(rest, e) / (l * l));
      if (touches.some(q => dot(rest, q.n) < -1e-6)) return;
    }
    if (dot(rest, first) < 0) return;
  }
}
/** Goes as far as it can, straight. */
function push(space: Space, s: Visitor, way: V3): Touch | undefined {
  const { p, body } = bodyOf(s), hit = space.sweep(p, way, body);
  s.eye = add(s.eye, hit ? sub(hit.at, p) : way);
  return hit;
}

/** The nearest free place for a body whose own is taken, looked for in a fixed order: straight up out of the ground, then farther and farther about. */
export function freeSpot(space: Space, s: Visitor): { eye: V3; moved: number } {
  const fits = (eye: V3) => { const b = bodyOf(s, eye); return space.fits(b.p, b.body); };
  if (fits(s.eye)) return { eye: s.eye, moved: 0 };
  const R = space.contents.relief.radiusM, up = unit(s.eye), over = (eye: V3): V3 => { const d = unit(eye), h = R + space.ground.height(d) + (s.mode === 'fly' ? 2 * BALL : s.high) + 0.05; return len(eye) < h ? mul(d, h) : eye; };
  const straight = over(s.eye); if (fits(straight)) return { eye: straight, moved: len(sub(straight, s.eye)) };
  const x = unit(flat(s.top[0] * up[0] + s.top[1] * up[1] + s.top[2] * up[2] > 0.9 ? s.ahead : s.top, up)), y = cross(up, x);
  for (let k = 0, r = 0.4; k < 18; k++, r *= 1.4) for (let j = 1; j >= -1; j--) for (let i = 0; i < 8; i++) {
    const a = i / 8 * 2 * Math.PI, d = unit(add(add(mul(x, cos(a)), mul(y, sin(a))), mul(up, j))), c = add(straight, mul(d, r));
    for (const e of [c, over(c)]) if (fits(e)) return { eye: e, moved: len(sub(e, s.eye)) };
  }
  const top = mul(up, R + space.contents.relief.most + 100);
  return { eye: top, moved: len(sub(top, s.eye)) };
}

const holds = (n: V3, up: V3, m: { hold: number }) => { const c = dot(n, up); return c > 0 && 1 - c * c <= m.hold * m.hold * c * c; };

/** One step of 1/120 s. */
export function step(w: World, s: Visitor, wish: Wish, set: Settings = SETTINGS): void {
  const { space } = w; s.step++; s.tell = undefined;
  if (space.step !== s.step) space.at(s.step);
  if (s.on && s.mover) ride(space, s);
  if (!set.through) {
    const b = bodyOf(s), to = space.pushed(b.p, b.body, s.on ? s.mover : undefined);
    if (to !== b.p) { s.eye = add(s.eye, sub(to, b.p)); s.rest = false; }
    unstick(space, s);
  }
  if (wish.fly && s.mode !== 'fly') { s.mode = 'fly'; if (s.on) s.v = along(s.v, unit(s.eye), 1.2); s.on = s.rest = s.swims = false; s.mover = undefined; s.high = BALL; s.room = 1; s.guard = undefined; }
  else if (wish.land && s.mode === 'fly') s.mode = 'walk';
  const up = unit(s.eye);
  look(w, s, wish, up);
  if (s.mode === 'fly') fly(w, s, wish, set); else if (set.through) { s.eye = along(s.eye, wishWay(s, wish, up), 1.4 * DT); } else walk(w, s, wish, set, up);
  turnWith(w, s, up);
  // The picture's own small debts.
  s.lag *= LAG; if (Math.abs(s.lag) < 1e-5) s.lag = 0;
  s.dipV += (-140 * s.dip - 21 * s.dipV) * DT; s.dip += s.dipV * DT; if (Math.abs(s.dip) + Math.abs(s.dipV) < 1e-5) s.dip = s.dipV = 0;
}

/** Steps up to a step's number. `wish` is asked by number, so the frames a run was cut into leave no mark. */
export function advance(w: World, s: Visitor, to: number, wish: (step: number) => Wish, set: Settings = SETTINGS): Visitor {
  while (s.step < to) step(w, s, wish(s.step + 1), set);
  return s;
}

function ride(space: Space, s: Visitor): void {
  const a = space.pose(s.mover!, s.step - 1), b = space.pose(s.mover!, s.step);
  if (!a || !b) { s.mover = undefined; s.rest = false; return; }
  const with_ = (v: V3) => outOf(b.turn, into(a.turn, v)), to = add(b.at, with_(sub(s.eye, a.at)));
  s.eye = to; s.v = with_(s.v); s.ahead = with_(s.ahead); s.top = with_(s.top); s.floor = with_(s.floor);
}
/** Out of what has come into the body: an edit that raised the land, another version of the world, a moving thing. */
function unstick(space: Space, s: Visitor): void {
  for (let n = 0; n < 6; n++) {
    const { p, body } = bodyOf(s), g = space.nearest(p, body, 0);
    if (!g || g.gap > -SKIN) return;
    s.rest = false;
    if (g.gap < -0.4 || n === 5) {
      const f = freeSpot(space, s), up = unit(s.eye), d = sub(f.eye, s.eye), lift = dot(d, up), aside = len(flat(d, up));
      s.eye = f.eye; if (f.moved > 0.4) { s.lag = 0; s.tell = aside < 0.1 && lift > 0 ? `This place is now under the ground: lifted ${lift.toFixed(1)} m` : `This place is taken: moved ${f.moved.toFixed(1)} m to the nearest free spot`; }
      return;
    }
    const by = mul(g.n, -g.gap + SKIN / 2); s.lag -= dot(by, unit(s.eye)); s.eye = add(s.eye, by);
  }
}

const near = (w: World, s: Visitor) => len(s.eye) < 1.3 * w.space.contents.relief.radiusM;
const turned = (v: V3, k: V3, a: number): V3 => { const c = cos(a), t = sin(a), x = cross(k, v); return add(add(mul(v, c), mul(x, t)), mul(k, dot(k, v) * (1 - c))); };
/** Turns the look. The axes are right-handed: ahead x top is right. */
function look(w: World, s: Visitor, wish: Wish, up: V3): void {
  if (wish.turn) { const k = near(w, s) ? up : s.top; s.ahead = turned(s.ahead, k, -wish.turn); s.top = turned(s.top, k, -wish.turn); }
  if (wish.tilt) {
    const side = unit(cross(s.ahead, s.top)); let a = wish.tilt;
    // Not over the zenith while there is a ground.
    if (near(w, s)) { const c = clamp(dot(s.ahead, up), -1, 1), to = dot(turned(s.ahead, side, a), up); if (Math.abs(to) > 0.9998 && Math.abs(to) > Math.abs(c) || dot(turned(s.top, side, a), up) < 0.02) a = 0; }
    s.ahead = turned(s.ahead, side, a); s.top = turned(s.top, side, a);
  }
  // The horizon comes level near a world, gently.
  if (near(w, s)) { const f = flat(up, s.ahead), l = len(f); if (l > 0.01) { const t = mul(f, 1 / l), c = dot(t, s.top); s.top = c > 0.999999 || s.mode === 'walk' && c > 0.9 ? t : unit(add(s.top, mul(t, c < -0.9 ? 0.05 : 0.02))); } }
  s.ahead = unit(s.ahead); s.top = unit(flat(s.top, s.ahead));
}
/** Going round a world turns the look along: the least turn from the old up to the new. No pole is special. */
function turnWith(w: World, s: Visitor, was: V3): void {
  if (!near(w, s)) return;
  const up = unit(s.eye); s.ahead = unit(carry(s.ahead, was, up)); s.top = unit(flat(carry(s.top, was, up), s.ahead)); s.v = carry(s.v, was, up);
}
/** Level way asked for, no longer than 1. */
function wishWay(s: Visitor, wish: Wish, up: V3): V3 {
  const side = unit(cross(s.ahead, s.top)), f = unit(cross(up, side)), v = add(mul(f, wish.ahead), mul(side, wish.aside)), l = len(v);
  return l > 1 ? mul(v, 1 / l) : v;
}

/** What is under the feet: the support itself, and whether a foot holds on it. A thin probe sees the face behind an edge the round body rests on. */
function footing(w: World, s: Visitor, hit: Touch, up: V3): { m: Matter; n: V3; ok: boolean } {
  const { space } = w, R = space.contents.relief.radiusM, m: Matter = hit.what === 'ground' ? space.ground.matter(up, len(s.eye) - s.high - R) : { what: hit.what, hold: hit.grip ?? 0.9, slide: 0.6 * (hit.grip ?? 0.9) };
  if (holds(hit.n, up, m)) return { m, n: hit.n, ok: true };
  const foot = along(s.eye, up, 0.1 - s.high), q = space.sweep(foot, mul(up, -0.1 - STEP_UP), { r: 0.04, tall: 0, up });
  if (q && dot(q.n, up) > 0.5) { const o = q.what === 'ground' ? m : { what: q.what, hold: q.grip ?? 0.9, slide: 0.6 }; if (holds(q.n, up, o)) return { m: o, n: q.n, ok: true }; }
  return { m, n: hit.n, ok: false };
}

function walk(w: World, s: Visitor, wish: Wish, set: Settings, up: V3): void {
  const { space } = w, R = space.contents.relief.radiusM, r = len(s.eye), g = pull(w, r), G = gait(g, set.kind);
  const level = space.contents.relief.water?.(up), deep = level === undefined ? -Infinity : level + R - (r - s.high), asked = wishWay(s, wish, up), wants = len(asked) > 1e-6;
  s.under = level !== undefined && r - R < level - 0.1;
  if (!s.swims && deep > 1.2 && s.high > 0.9 || s.under && !s.on) { if (!s.swims) { s.swims = true; s.on = s.rest = false; s.mover = undefined; } }
  if (s.swims) { swim(w, s, wish, up, level); if (s.swims) return; }
  // Legs: down to the ground first, then they lift the eye.
  const want = wish.crouch ? CROUCH : w.eyes ?? STAND;
  if (s.high !== want) { s.rest = false; legs(space, s, want, up, 2.6); }
  const v0 = s.v;
  if (s.on) {
    const under = { t: 0, at: s.eye, n: s.floor, what: s.stands ?? 'ground' } as Touch, f = footing(w, s, under, up);
    const slope = dot(asked, s.floor) / Math.max(dot(s.floor, up), 0.2);                            // below zero: uphill
    const base = wish.pace ?? G.walk, fast = wish.pace !== undefined ? 3 * base : G.run;
    const wade = clamp(deep / 1.1, 0, 1), most = (wish.run && !wish.crouch ? fast : wish.crouch ? 0.5 * base : base) * (f.m.pace ?? 1) * (1 - 0.5 * wade);
    // Tobler 1993: 6 exp(-3.5 |tan + 0.05|) km/h, as a share of the pace on the level.
    const speed = most * exp(-3.5 * (Math.abs(-slope + 0.05) - 0.05)), to = wants ? along(asked, up, -dot(asked, s.floor) / Math.max(dot(s.floor, up), 0.2)) : [0, 0, 0] as V3;
    if (wish.jump && !wish.crouch) { s.v = along(s.v, up, G.jump * (1 - 0.7 * wade)); leave(space, s); fall(w, s, asked, base, g, up); return; }
    if (s.rest && !wants) return support(space, s, up);
    s.rest = false;
    const target = wants ? mul(to, speed) : to, d = sub(target, s.v), l = len(d), grip = Math.max(Math.min(f.m.hold, 0.9) * g, set.kind ? (f.m.hold < 0.3 ? 0.5 : 2.2) : 0);
    const limit = wish.pace !== undefined && f.m.hold >= 0.3 ? Math.max(9, Math.min(speed * 2, 24)) : 9, can = Math.min(wish.pace !== undefined && f.m.hold >= 0.3 ? Math.max(grip, limit) : grip, limit) * DT;
    s.v = l <= can ? target : along(s.v, d, can / l);
    if (!wants && len(s.v) < 1e-9) { s.v = [0, 0, 0]; s.rest = true; return support(space, s, up); }
    const from = s.eye, way = mul(s.v, DT), touches: Touch[] = [];
    slide(space, s, way, touches);
    const wall = touches.find(t => !holds(t.n, up, f.m));
    if (wall && len(way) > 0) stepUp(w, s, from, way, up);
    // Down onto the ground again, over hollows no deeper than a step.
    const drop = push(space, s, mul(up, -STEP_UP));
    if (!drop) { s.eye = along(s.eye, up, STEP_UP); leave(space, s); s.v = along(s.v, up, clamp(dot(v0, up), -3, 0)); s.pace *= 0.98; return; }
    const g2 = footing(w, s, drop, up); s.floor = g2.n; s.stands = drop.what; s.mover = drop.mover;
    const gone = sub(s.eye, from), rose = dot(gone, up) - dot(way, up);
    if (Math.abs(rose) > 0.006) s.lag = clamp(s.lag - rose, -0.5, 0.5);
    // What was asked and could not be had is not kept.
    if (touches.length) { const h = flat(gone, up), m = len(h) / DT, k = len(flat(s.v, up)); if (k > 1e-9 && m < k) s.v = mul(gone, Math.min(1 / DT, k / DT / Math.max(len(gone) / DT, 1e-9))); }
    if (!g2.ok) { leave(space, s); s.stands = drop.what; }
    const went = len(flat(gone, up)); s.walked += went; s.pace += (Math.min(went / DT / Math.max(G.walk, 0.1), 2) - s.pace) * 0.02;
    return;
  }
  fall(w, s, asked, wish.pace ?? G.walk, g, up);
}
/** Asleep on its feet: only looks whether the ground is still there. */
function support(space: Space, s: Visitor, up: V3): void {
  s.pace *= 0.97;
  const { p, body } = bodyOf(s), g = space.nearest(p, body, 0.03);
  if (!g) { s.rest = false; const hit = push(space, s, mul(up, -STEP_UP)); if (!hit) { s.eye = along(s.eye, up, STEP_UP); leave(space, s); } }
}
/** Off the ground: takes along the speed of what carried it. */
function leave(space: Space, s: Visitor): void {
  if (s.mover) { const a = space.pose(s.mover, s.step - 1), b = space.pose(s.mover, s.step); if (a && b) s.v = along(s.v, sub(add(b.at, outOf(b.turn, into(a.turn, sub(s.eye, a.at)))), s.eye), STEPS); }
  s.on = s.rest = false; s.mover = undefined; s.stands = undefined;
}
/** Over a step: up, on, and down again; kept only if it leads farther and ends where a foot holds. */
function stepUp(w: World, s: Visitor, from: V3, way: V3, up: V3): void {
  const { space } = w, got = s.eye, level = flat(way, up), l = len(level); if (!(l > 0)) return;
  s.eye = from; push(space, s, mul(up, STEP_UP)); const rose = dot(sub(s.eye, from), up);
  // At least far enough to stand over the edge and not beside it.
  push(space, s, mul(level, Math.max(1, 0.02 / l)));
  const hit = push(space, s, mul(up, -rose)), on = dot(sub(s.eye, from), level), was = dot(sub(got, from), level);
  if (!hit || on <= was + 1e-6 || dot(sub(s.eye, from), up) < 0.005 || !footing(w, s, hit, up).ok) s.eye = got;
}
/** In the air, or sliding on what is too steep to stand on. */
function fall(w: World, s: Visitor, asked: V3, walkPace: number, g: number, up: V3): void {
  const { space } = w; s.pace *= 0.985;
  let a = mul(up, -g);
  if (w.spin) { const o = w.spin; a = sub(a, add(mul(cross(o, s.v), 2), cross(o, cross(o, s.eye)))); }
  const speed = len(s.v);
  if (w.air) a = along(a, s.v, -Math.min(0.0044 * w.air * speed, 30));
  // A little say over where one comes down.
  if (len(flat(s.v, up)) < walkPace || dot(asked, s.v) < 0) a = along(a, asked, 1.2);
  s.v = along(s.v, a, DT);
  const touches: Touch[] = []; slide(space, s, mul(s.v, DT), touches);
  for (const t of touches) {
    const into_ = -dot(s.v, t.n); if (into_ <= 0) continue;
    s.v = along(s.v, t.n, into_);
    const f = footing(w, s, t, up);
    if (f.ok && (dot(s.v, up) < 0.5 || into_ > 0.2)) {
      s.on = true; s.floor = f.n; s.stands = t.what; s.mover = t.mover; s.dipV -= clamp(0.55 * into_, 0, 3.2);
      if (t.mover) { const p = space.pose(t.mover, s.step - 1), q = space.pose(t.mover, s.step); if (p && q) s.v = along(s.v, sub(add(q.at, outOf(q.turn, into(p.turn, sub(s.eye, p.at)))), s.eye), -STEPS); }
      s.v = flat(s.v, f.n); return;
    }
    // Rubbing: as strong as it was pressed on.
    const l = len(s.v), rub = f.m.slide * into_; s.v = l > rub ? mul(s.v, 1 - rub / l) : [0, 0, 0];
  }
}
/** Legs grow or fold: down from a still eye while there is room, then the eye goes up; folding on the ground lowers the eye. */
function legs(space: Space, s: Visitor, want: number, up: V3, rate: number): void {
  const d = clamp(want - s.high, -rate * DT, rate * DT);
  if (d < 0) { s.high += d; if (s.on) s.eye = along(s.eye, up, d); return; }
  const was = s.eye, a = bodyOf(s), down = space.sweep(a.p, mul(up, -d), a.body), reach = down ? d * down.t : d;
  s.high += reach;
  if (reach < d) { s.eye = was; const b = bodyOf(s), head = space.sweep(b.p, mul(up, d - reach), b.body), rise = head ? (d - reach) * head.t : d - reach; s.eye = along(was, up, rise); s.high += rise; }
}
function swim(w: World, s: Visitor, wish: Wish, up: V3, level: number | undefined): void {
  const { space } = w, R = space.contents.relief.radiusM, alt = len(s.eye) - R;
  if (level === undefined || alt > level + 1.2) { s.swims = false; return; }
  if (s.high !== FLOAT) legs(space, s, FLOAT, up, 1.2);
  const dive = wish.crouch || wish.rise < 0 || wish.ahead > 0 && dot(s.ahead, up) < -0.35, below = alt < level - 0.25;
  let to: V3;
  const base = wish.pace !== undefined ? Math.min(wish.pace, 6) : 1.1, pace = wish.run ? (wish.pace !== undefined ? 2 * base : 1.9) : base;
  if (dive || below) { const side = unit(cross(s.ahead, s.top)); to = add(add(mul(s.ahead, wish.ahead), mul(side, wish.aside)), mul(up, wish.crouch ? -1 : wish.jump ? 1 : wish.rise)); const l = len(to); if (l > 1) to = mul(to, 1 / l); to = mul(to, pace); }
  else to = along(mul(wishWay(s, wish, up), pace), up, clamp(3 * (level + AFLOAT - alt), -1.5, 1.5));
  // Not out of the water like a cork.
  if (!dive && alt > level + 0.05) to = along(flat(to, up), up, clamp(3 * (level + AFLOAT - alt), -1.5, 1.5));
  s.v = add(s.v, mul(sub(to, s.v), alt > level + 0.4 ? 0 : WATER)); if (alt > level + 0.4) s.v = along(s.v, up, -pull(w, len(s.eye)) * DT);
  const touches: Touch[] = []; slide(space, s, mul(s.v, DT), touches);
  for (const t of touches) { const k = -dot(s.v, t.n); if (k > 0) s.v = along(s.v, t.n, k); }
  // Shallow enough to stand with the head out.
  if (!dive && !below) { const p = along(s.eye, up, -s.high + 0.06), hit = space.sweep(p, mul(up, -1), { r: 0.05, tall: 0, up }); if (hit && level + R - (len(hit.at) - 0.05) < 1.05 && dot(hit.n, up) > 0.6) { s.swims = false; s.on = false; } }
  s.pace *= 0.985;
}

function fly(w: World, s: Visitor, wish: Wish, set: Settings): void {
  const { space } = w, R = space.contents.relief.radiusM, r = len(s.eye), up = mul(s.eye, 1 / r), alt = r - R, side = unit(cross(s.ahead, s.top)), level = space.contents.relief.water?.(up), wet = level !== undefined && alt < level;
  s.under = wet;
  // Speed goes with the room there is. The bound of `clear` is up to half too small, so the height over the ground helps.
  let room = Math.max(space.clear(s.eye) - BALL, 0.3);
  if (alt < space.contents.relief.most + 2000) room = Math.max(room, Math.min(0.5 * (alt - space.contents.relief.top(up, 0)), 4 * room));
  for (const v of w.veils ?? []) {
    if (v.height !== undefined) room = Math.min(room, Math.abs(alt - v.height) + v.m);
    if (v.ring) { const z = dot(s.eye, v.ring.pole), a = Math.sqrt(Math.max(r * r - z * z, 0)), beside = Math.max(v.ring.from - a, a - v.ring.to, 0); room = Math.min(room, Math.abs(z) + beside + v.m); }
  }
  if (set.through) room = Math.max(room, Math.abs(alt) / 2, 2);
  s.room += (Math.max(room, 0.3) - s.room) * ROOM;
  let to = add(add(mul(s.ahead, wish.ahead), mul(side, wish.aside)), mul(near(w, s) ? up : s.top, wish.rise)); const l = len(to); if (l > 1) to = mul(to, 1 / l);
  const speed = Math.max(5, 1.2 * s.room) * (wish.haste ?? 1) * (wish.run ? 3 : 1); to = mul(to, wet ? Math.min(speed, 6) : speed);
  const was = len(s.v); s.v = add(s.v, mul(sub(to, s.v), len(to) >= was || wet ? QUICK : was > 60 ? FAST : l > 0 ? SLOW : 2 * SLOW));
  if (!(len(s.v) > 1e-4) && !(l > 0)) { s.v = [0, 0, 0]; if (s.rest) return; s.rest = true; } else s.rest = false;
  if (set.through) { s.eye = along(s.eye, s.v, DT); return; }
  // Soft resistance: what it would meet within half a second stands as a plane, and the speed towards that is held to the way left over 0.4 s.
  // The rest is turned along it, so a dive becomes a skim and a wall a slide.
  if (s.step % 3 === 0 || !s.guard) { const q = len(s.v) > 0.5 ? space.sweep(s.eye, mul(s.v, 0.5), { r: BALL, tall: 0, up }) : undefined; s.guard = q && q.what !== 'too long a way' ? { n: q.n, at: dot(q.at, q.n) } : undefined; }
  if (s.guard) {
    const n = s.guard.n, left = Math.max(dot(s.eye, n) - s.guard.at - 0.3, 0), toward = -dot(s.v, n), may = left / 0.4 + 0.15;
    if (toward > may) { const before = len(s.v), t = along(s.v, n, toward), m = len(t); s.v = along(m > 0.2 * before ? mul(t, Math.min(Math.sqrt(Math.max(before * before - may * may, 0)) / m, 1 + 0.02)) : t, n, -may); }
  }
  const touches: Touch[] = []; slide(space, s, mul(s.v, DT), touches);
  for (const t of touches) { const k = -dot(s.v, t.n); if (k > 0) s.v = along(s.v, t.n, k); }
}

export interface View { eye: V3; ahead: V3; top: V3 }
/** The picture's eye at one step: the true one, less what is still eased out, with the stride's sway and the knees. */
export function viewOf(s: Visitor, set: Settings = SETTINGS): View {
  const up = unit(s.eye), side = unit(cross(s.ahead, s.top)), k = set.sway * (s.mode === 'walk' && s.on ? Math.min(s.pace, 1.8) : 0);
  // Two steps of 0.72 m to a stride; the head is highest over the standing leg, and goes from side to side once in two steps.
  const ph = s.walked / 1.44 * 2 * Math.PI, bob = k ? 0.016 * k * cos(2 * ph) : 0, sway = k ? 0.009 * k * sin(ph) : 0;
  const lift = s.lag + (set.sway > 0 ? clamp(s.dip, -0.35, 0.1) : 0) + bob, least = s.mode === 'walk' ? -(s.high - 0.35) : 0;
  return { eye: along(along(s.eye, up, clamp(lift, Math.min(least, 0), CROWN / 2)), side, sway), ahead: s.ahead, top: s.top };
}
/** Between two steps, for a frame that falls there. */
export function between(a: View, b: View, share: number): View {
  const mix = (x: V3, y: V3) => add(mul(x, 1 - share), mul(y, share)), ahead = unit(mix(a.ahead, b.ahead));
  return { eye: mix(a.eye, b.eye), ahead, top: unit(flat(mix(a.top, b.top), ahead)) };
}
/** How near the camera may begin to draw, m, so that its first plane cuts nothing: the free distance about the eye over the slant to the picture's corner. */
export function nearLimit(w: World, eye: V3, halfTan: number, aspect: number): number {
  const g = w.space.nearest(eye, { r: 0, tall: 0, up: unit(eye) }, 2);
  return 0.9 * Math.max(g ? g.gap : 2, 0.01) / Math.sqrt(1 + halfTan * halfTan * (1 + aspect * aspect));
}
