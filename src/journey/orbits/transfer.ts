// Transfers by patched conics: inside a world's reach only that world pulls. Every answer is a chain of whole conics that meet in
// place and speed at the patches, with a kick where the engine works. The places of the patches depend on the paths and the paths on
// the places, so the chain is found by going round until nothing moves (some 8 to 25 rounds); what is left is stated as `miss`.
import { anomaly, anomalyAt, atAnomaly, axes, circle, period, through, timeOf, type Elements, type State } from './conic';
import { lambert } from './lambert';
import { cos, sin } from '../../universe/det';
import type { System } from '../system';
import { acos, add, asin, atan2, clamp, cross, dot, len, PI, scale, spin, sub, unit, type V3 } from './vec';

export interface Leg { frame: string; path: Elements; t0: number; t1: number }
/** An instant change of speed where two conics meet. */
export interface Kick { frame: string; at: number; r: V3; dv: number; before: Elements; after: Elements; why: 'leave' | 'arrive' | 'flyby' | 'plane' | 'change' | 'down' }
export interface Route { legs: Leg[]; kicks: Kick[]; dv: number; /** Largest gap left at a patch, m. */ miss: number }

/** Where a path begins or ends. */
export type Port =
  /** Round orbit of radius q about a world. `pole`: the wish for its plane, right-handed; the nearest plane that serves is taken. */
  | { world: string; q: number; pole: V3; /** Also closest and farthest, for an ellipse with this far point. */ far?: number }
  /** The path one is on: any conic about a world. */
  | { world: string; path: Elements };
const isPath = (p: Port): p is { world: string; path: Elements } => 'path' in p;

/** v without its part along unit u, made unit: the plane's pole nearest the wish. */
export const poleNear = (wish: V3, u: V3): V3 => { let n = add(wish, u, -dot(wish, u)); if (len(n) < 1e-6 * len(wish)) n = cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]); return unit(n); };

/** A conic with closest distance q crossing radius R with speed v (vector, seen from the world), plane about n (square to v). */
function gate(mu: number, R: number, q: number, v: V3, n: V3, out: boolean) {
  const s = len(v), e = 1 + q * (s * s / mu - 2 / R);
  if (!(e >= 0) || !(s > 0)) return null;
  const o: Elements = { mu, q, e, inc: 0, node: 0, peri: 0, tp: 0 }, x = anomalyAt(o, R);
  if (!(x > 0)) return null;
  const w = asin(clamp(Math.sqrt(mu * q * (1 + e)) / (R * s), 0, 1));
  return { r: scale(spin(unit(v), n, out ? -w : w - PI), R), dt: timeOf(mu, q, e, x) };
}
/** Speed at R of the conic that takes dt from its closest point q out to R. Straight answer: the time falls steadily with e. */
function reachIn(mu: number, q: number, R: number, dt: number): { e: number; long: boolean } | null {
  const least = (R - q) / (R + q), T = (e: number) => timeOf(mu, q, e, anomalyAt({ mu, q, e, inc: 0, node: 0, peri: 0, tp: 0 }, R));
  let a = least * (1 + 1e-12) + 1e-15, b = Math.max(1, 2 * least), long = false;
  if (T(a) < dt) {                                               // over the top and down again
    long = true; const D = (e: number) => { const o = { mu, q, e, inc: 0, node: 0, peri: 0, tp: 0 }; return period(o) - T(e); };
    b = 0.9999; if (D(b) < dt) return null;
    for (let i = 0; i < 70; i++) { const m = (a + b) / 2; if (D(m) < dt) a = m; else b = m; }
    return { e: (a + b) / 2, long };
  }
  while (T(b) > dt) { b *= 2; if (b > 1e7) return null; }
  for (let i = 0; i < 70; i++) { const m = (a + b) / 2; if (T(m) > dt) a = m; else b = m; }
  return { e: (a + b) / 2, long };
}
/** Speed at r of the conic that left (or will reach) its closest point q in dt, in the plane about n. */
function free(mu: number, r: V3, q: number, dt: number, n: V3, out: boolean): V3 | null {
  const R = len(r), s = reachIn(mu, q, R, dt); if (!s) return null;
  const h = Math.sqrt(mu * q * (1 + s.e)), v2 = mu * (2 / R - (1 - s.e) / q), up = Math.sqrt(Math.max(0, v2 - h * h / (R * R))) * (out !== s.long ? 1 : -1), u = scale(r, 1 / R);
  return add(scale(u, up), cross(n, u), h / R);
}
const kick = (frame: string, at: number, before: Elements, after: Elements, why: Kick['why']): Kick => { const a = atT(before, at), b = atT(after, at); return { frame, at, r: b.r, dv: len(sub(b.v, a.v)), before, after, why }; };
const atT = (o: Elements, t: number): State => { let d = t - o.tp; if (o.e < 1) { const p = period(o); d -= Math.round(d / p) * p; } return atAnomaly(o, anomaly(o.mu, o.q, o.e, d), axes(o)); };

/** The round (or, with `far`, stretched) orbit that touches a conic at its closest point. */
function parking(o: Elements, far?: number): Elements { const e = far && far > o.q ? (far - o.q) / (far + o.q) : 0; return { ...o, e }; }

export interface Ask { from: Port; to: Port; /** Time of the kick that leaves. */ leave: number; /** Time of the kick that arrives. */ arrive: number;
  /** Side the long part goes round on, right-handed. */ pole: V3; turns?: number; slow?: boolean;
  /** Do not brake at the end: pass at the closest point. */ pass?: boolean }

/** From one world to another. Null if no such path. */
export function transfer(sys: System, a: Ask): Route | null {
  const { from, to } = a, F = from.world, T = to.world;
  if (F === T) return isPath(from) || isPath(to) ? null : raise(sys, a);
  const C = sys.common(F, T), w1 = sys.get(F), w2 = sys.get(T), mu = sys.get(C).mu;
  // A path about a world other than the shared one leaves through its gate, found by meeting half way instead.
  if (isPath(from) && F !== C) return null;
  if (isPath(to)) return null;
  if (!(mu > 0) || w1.kind === 'star' && w2.kind === 'star') return null;
  if (T !== C && w2.parent !== C || F !== C && w1.parent !== C) return null;
  const out = F !== C, into = T !== C; let tx = a.leave, te = a.arrive, o1: V3 = [0, 0, 0], o2: V3 = [0, 0, 0], v1: V3 = [0, 0, 0], v2: V3 = [0, 0, 0];
  let r1: V3 = [0, 0, 0], r2: V3 = [0, 0, 0], miss = Infinity, before = Infinity, soft = 1, W1: State = { r: r1, v: v1 }, W2 = W1, first = true;
  const start = isPath(from) ? atT(from.path, a.leave) : null;
  for (let round = 0; round < 60; round++) {
    W1 = out ? sys.from(C, F, tx) : W1; W2 = into ? sys.from(C, T, te) : W2;
    if (te <= tx) return null;
    if (out || start) r1 = start ? start.r : add(W1.r, o1);
    if (into) r2 = add(W2.r, o2);
    if ((out || start) && into) { const s = lambert(mu, r1, r2, te - tx, a.pole, a.turns ?? 0, a.slow); if (!s) return null; [v1, v2] = s; }
    else if (into) { const v = free(mu, r2, (from as { q: number }).q, te - tx, poleNear((from as { pole: V3 }).pole, unit(r2)), true); if (!v) return null; v2 = v; }
    else { const v = free(mu, r1, (to as { q: number }).q, te - tx, poleNear((to as { pole: V3 }).pole, unit(r1)), false); if (!v) return null; v1 = v; }
    let gap = 0;
    if (out) {
      const p = from as { q: number; pole: V3 }, v = sub(v1, W1.v), g = gate(w1.mu, w1.reach, p.q, v, poleNear(p.pole, unit(v)), true); if (!g) return null;
      gap = Math.max(gap, len(sub(g.r, o1)), Math.abs(a.leave + g.dt - tx) * len(v)); o1 = first ? g.r : add(o1, sub(g.r, o1), soft); tx = first ? a.leave + g.dt : tx + (a.leave + g.dt - tx) * soft;
    }
    if (into) {
      const p = to as { q: number; pole: V3 }, v = sub(v2, W2.v), g = gate(w2.mu, w2.reach, p.q, v, poleNear(p.pole, unit(v)), false); if (!g) return null;
      gap = Math.max(gap, len(sub(g.r, o2)), Math.abs(a.arrive - g.dt - te) * len(v)); o2 = first ? g.r : add(o2, sub(g.r, o2), soft); te = first ? a.arrive - g.dt : te + (a.arrive - g.dt - te) * soft;
    }
    miss = gap; if (gap < 1e-3 || (gap < 0.1 && gap >= before && round > 30)) break;
    if (!first && gap > 0.7 * before) soft = Math.max(0.15, soft * 0.6);
    before = gap; first = false;
  }
  if (!(miss < 1000)) return null;
  // Take the places from the last round and lay the conics through them, so that place and speed agree at the patches to rounding.
  W1 = out ? sys.from(C, F, tx) : W1; W2 = into ? sys.from(C, T, te) : W2;
  const legs: Leg[] = [], kicks: Kick[] = []; let way: Elements;
  if (out || start) {
    r1 = start ? start.r : add(W1.r, o1);
    if (into) { r2 = add(W2.r, o2); const s = lambert(mu, r1, r2, te - tx, a.pole, a.turns ?? 0, a.slow); if (!s) return null; [v1, v2] = s; }
    way = through(mu, { r: r1, v: v1 }, tx);
  } else { r2 = add(W2.r, o2); way = through(mu, { r: r2, v: v2 }, te); }
  let leave = a.leave, arrive = a.arrive;
  if (out) {
    const h = through(w1.mu, { r: sub(r1, W1.r), v: sub(v1, W1.v) }, tx); leave = h.tp; const p = from as { far?: number };
    legs.push({ frame: F, path: h, t0: leave, t1: tx }); kicks.push(kick(F, leave, parking(h, p.far), h, 'leave'));
  } else if (start) kicks.push(kick(C, a.leave, (from as { path: Elements }).path, way, 'change'));
  else { leave = near(way, a.leave); kicks.push(kick(C, leave, parking(way, (from as { far?: number }).far), way, 'leave')); }
  if (!into) arrive = near(way, a.arrive);
  legs.push({ frame: C, path: way, t0: out ? tx : leave, t1: into ? te : arrive });
  if (into) {
    const e = atT(way, te), h = through(w2.mu, { r: sub(e.r, W2.r), v: sub(e.v, W2.v) }, te); arrive = h.tp;
    legs.push({ frame: T, path: h, t0: te, t1: arrive }); if (!a.pass) kicks.push(kick(T, arrive, h, parking(h, (to as { far?: number }).far), 'arrive'));
  } else if (!a.pass) kicks.push(kick(C, arrive, way, parking(way, (to as { far?: number }).far), 'arrive'));
  if (kicks.some(k => !Number.isFinite(k.dv))) return null;
  return { legs, kicks, dv: kicks.reduce((s, k) => s + k.dv, 0), miss };
}
/** The passage of the closest point nearest to t. */
export const near = (o: Elements, t: number) => o.e < 1 ? o.tp + Math.round((t - o.tp) / period(o)) * period(o) : o.tp;

/** Hohmann's way between two round orbits of one world: half an ellipse that touches both. */
export function raise(sys: System, a: Ask): Route | null {
  const f = a.from as { world: string; q: number; pole: V3 }, t = a.to as { q: number }, mu = sys.get(f.world).mu, lo = Math.min(f.q, t.q), hi = Math.max(f.q, t.q);
  if (!(hi > lo)) return null;
  const c = circle(mu, f.q, f.pole, a.leave), s = atT(c, a.leave), v = Math.sqrt(2 * mu * t.q / (f.q * (f.q + t.q))), way = through(mu, { r: s.r, v: scale(unit(s.v), v) }, a.leave), T = period(way) / 2, e = atT(way, a.leave + T);
  const end = through(mu, { r: e.r, v: scale(unit(e.v), Math.sqrt(mu / t.q)) }, a.leave + T);
  const kicks = [kick(f.world, a.leave, c, way, 'leave'), kick(f.world, a.leave + T, way, end, 'arrive')];
  return { legs: [{ frame: f.world, path: way, t0: a.leave, t1: a.leave + T }], kicks, dv: kicks[0]!.dv + kicks[1]!.dv, miss: 0 };
}

/**
 * Past a world on the way to another. The two speeds seen from it settle the plane and the closest point; what the pull cannot turn
 * or stretch the engine does at that point (`flyby` kick; near 0 is a free slingshot). `pass`: when it is closest. `lowest`: refuse to go under.
 */
export function flyby(sys: System, a: Ask & { via: string; at: number; lowest: number }): Route | null {
  const V = sys.get(a.via), C = V.parent, { from, to } = a, mu = C ? sys.get(C).mu : 0;
  if (!C || isPath(to) || isPath(from) && from.world !== C) return null;
  const F = sys.get(from.world), T = sys.get(to.world), out = F.id !== C, into = T.id !== C;
  if (out && F.parent !== C || into && T.parent !== C) return null;
  const R = V.reach; let tx = a.leave, te = a.arrive, i1 = a.at, i2 = a.at, o1: V3 = [0, 0, 0], o2 = o1, p1 = o1, p2 = o1, soft = 1, before = Infinity, miss = Infinity, q = a.lowest, first = true;
  let s1: [V3, V3] | null = null, s2: [V3, V3] | null = null; const start = isPath(from) ? atT(from.path, a.leave) : null;
  /** One side: speeds from a fixed end (or one free to turn round the shared world) to the passed world's gate. */
  const side = (go: boolean): [V3, V3] | null => {
    const t = go ? i1 : i2, M = sys.from(C, V.id, t), g = add(M.r, go ? p1 : p2);
    if (go) {
      if (out || start) return lambert(mu, start ? start.r : add(sys.from(C, F.id, tx).r, o1), g, t - tx, a.pole, a.turns ?? 0, a.slow);
      const p = from as { q: number; pole: V3 }, v = free(mu, g, p.q, t - a.leave, poleNear(p.pole, unit(g)), true); return v && [v, v];
    }
    if (into) return lambert(mu, g, add(sys.from(C, T.id, te).r, o2), te - t, a.pole);
    const p = to as { q: number; pole: V3 }, v = free(mu, g, p.q, a.arrive - t, poleNear(p.pole, unit(g)), false); return v && [v, v];
  };
  for (let round = 0; round < 80; round++) {
    if (!(i1 > tx) || !(te > i2)) return null;
    s1 = side(true); s2 = side(false); if (!s1 || !s2) return null;
    const M1 = sys.from(C, V.id, i1), M2 = sys.from(C, V.id, i2), a1 = sub(s1[1], M1.v), a2 = sub(s2[0], M2.v), n = unit(cross(a1, a2)), want = atan2(len(cross(a1, a2)), dot(a1, a2));
    if (!(len(n) > 0)) return null;
    const bend = (k: number) => bent(V.mu, R, k, len(a1)) + bent(V.mu, R, k, len(a2));
    let lo = V.radius * 1e-3, hi = R * 0.98;
    if (bend(hi) > want) { q = hi; } else { for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi); if (bend(m) > want) lo = m; else hi = m; } q = Math.sqrt(lo * hi); }
    const g1 = gate(V.mu, R, q, a1, n, false), g2 = gate(V.mu, R, q, a2, n, true); if (!g1 || !g2) return null;
    let gap = Math.max(len(sub(g1.r, p1)), len(sub(g2.r, p2)), Math.abs(a.at - g1.dt - i1) * len(a1), Math.abs(a.at + g2.dt - i2) * len(a2));
    const k = first ? 1 : soft; p1 = add(p1, sub(g1.r, p1), k); p2 = add(p2, sub(g2.r, p2), k); i1 += (a.at - g1.dt - i1) * k; i2 += (a.at + g2.dt - i2) * k;
    if (out) { const p = from as { q: number; pole: V3 }, W = sys.from(C, F.id, tx), v = sub(s1[0], W.v), g = gate(F.mu, F.reach, p.q, v, poleNear(p.pole, unit(v)), true); if (!g) return null; gap = Math.max(gap, len(sub(g.r, o1)), Math.abs(a.leave + g.dt - tx) * len(v)); o1 = add(o1, sub(g.r, o1), k); tx += (a.leave + g.dt - tx) * k; }
    if (into) { const p = to as { q: number; pole: V3 }, W = sys.from(C, T.id, te), v = sub(s2[1], W.v), g = gate(T.mu, T.reach, p.q, v, poleNear(p.pole, unit(v)), false); if (!g) return null; gap = Math.max(gap, len(sub(g.r, o2)), Math.abs(a.arrive - g.dt - te) * len(v)); o2 = add(o2, sub(g.r, o2), k); te += (a.arrive - g.dt - te) * k; }
    miss = gap; if (gap < 1e-3) break; if (!first && gap > 0.7 * before) soft = Math.max(0.1, soft * 0.7); before = gap; first = false;
  }
  if (!(miss < 1000) || q < a.lowest) return null;
  s1 = side(true); s2 = side(false); if (!s1 || !s2) return null;
  const legs: Leg[] = [], kicks: Kick[] = [], M1 = sys.from(C, V.id, i1), M2 = sys.from(C, V.id, i2), way1 = through(mu, { r: add(M1.r, p1), v: s1[1] }, i1), way2 = through(mu, { r: add(M2.r, p2), v: s2[0] }, i2);
  const h1 = through(V.mu, { r: p1, v: sub(s1[1], M1.v) }, i1), h2 = through(V.mu, { r: p2, v: sub(s2[0], M2.v) }, i2);
  let leave = a.leave;
  if (out) { const W = sys.from(C, F.id, tx), e = atT(way1, tx), h = through(F.mu, { r: sub(e.r, W.r), v: sub(e.v, W.v) }, tx); leave = h.tp; legs.push({ frame: F.id, path: h, t0: leave, t1: tx }); kicks.push(kick(F.id, leave, parking(h, (from as { far?: number }).far), h, 'leave')); }
  else if (start) kicks.push(kick(C, leave, (from as { path: Elements }).path, way1, 'change'));
  else { leave = near(way1, a.leave); kicks.push(kick(C, leave, parking(way1, (from as { far?: number }).far), way1, 'leave')); }
  legs.push({ frame: C, path: way1, t0: out ? tx : leave, t1: i1 });
  // Both sides pass the same closest point; the times differ by the little that was left over, so the kick sits at their mean.
  const mid = (h1.tp + h2.tp) / 2, dv = Math.abs(speedAt(h2) - speedAt(h1));
  legs.push({ frame: V.id, path: h1, t0: i1, t1: mid }, { frame: V.id, path: h2, t0: mid, t1: i2 });
  if (dv > 0.01) kicks.push({ frame: V.id, at: mid, r: atT(h1, mid).r, dv, before: h1, after: h2, why: 'flyby' });
  let arrive = near(way2, a.arrive);
  legs.push({ frame: C, path: way2, t0: i2, t1: into ? te : arrive });
  if (into) { const W = sys.from(C, T.id, te), e = atT(way2, te), h = through(T.mu, { r: sub(e.r, W.r), v: sub(e.v, W.v) }, te); arrive = h.tp; legs.push({ frame: T.id, path: h, t0: te, t1: arrive }); if (!a.pass) kicks.push(kick(T.id, arrive, h, parking(h, (to as { far?: number }).far), 'arrive')); }
  else if (!a.pass) kicks.push(kick(C, arrive, way2, parking(way2, (to as { far?: number }).far), 'arrive'));
  return { legs, kicks, dv: kicks.reduce((s, x) => s + x.dv, 0), miss: Math.max(miss, len(sub(atT(h1, mid).r, atT(h2, mid).r))) };
}
const speedAt = (o: Elements) => Math.sqrt(o.mu * (1 + o.e) / o.q);
/** How far the pull has turned the speed between the closest point q and distance R, where the speed is s. */
function bent(mu: number, R: number, q: number, s: number) {
  const e = 1 + q * (s * s / mu - 2 / R); if (!(e > 0)) return PI;
  return acos((q * (1 + e) / R - 1) / e) + asin(Math.sqrt(mu * q * (1 + e)) / (R * s)) - PI / 2;
}

/** One side of a meeting: from a port to place M (in `frame`) at tm. Speed there and the legs, in the order they are flown. */
function flank(sys: System, frame: string, port: Port, te: number, M: V3, tm: number, pole: V3, out: boolean, pass = false): { v: V3; legs: Leg[]; kicks: Kick[] } | null {
  const mu = sys.get(frame).mu, dt = Math.abs(tm - te), why = out ? 'leave' as const : 'arrive' as const;
  const lay = (o: Elements, ta: number): Leg => ({ frame, path: o, t0: out ? ta : tm, t1: out ? tm : ta });
  const solve = (r: V3) => out ? lambert(mu, r, M, dt, pole) : lambert(mu, M, r, dt, pole);
  if (isPath(port)) {
    if (port.world !== frame) return null;
    const s = atT(port.path, te), l = solve(s.r); if (!l) return null;
    const o = through(mu, { r: s.r, v: l[out ? 0 : 1] }, te);
    return { v: l[out ? 1 : 0], legs: [lay(o, te)], kicks: [out ? kick(frame, te, port.path, o, 'change') : kick(frame, te, o, port.path, 'arrive')] };
  }
  if (port.world === frame) {
    const v = free(mu, M, port.q, dt, poleNear(port.pole, unit(M)), out); if (!v) return null;
    const o = through(mu, { r: M, v }, tm), t = near(o, te), k = out ? kick(frame, t, parking(o, port.far), o, why) : kick(frame, t, o, parking(o, port.far), why);
    return { v, legs: [lay(o, t)], kicks: pass ? [] : [k] };
  }
  const W = sys.get(port.world); if (W.parent !== frame) return null;
  let o: V3 = [0, 0, 0], tg = te, s: State = o as never, l: [V3, V3] | null = null;
  for (let i = 0; i < 40; i++) {
    s = sys.from(frame, W.id, tg); l = solve2(add(s.r, o), tg); if (!l) return null;
    const v = sub(l[out ? 0 : 1], s.v), g = gate(W.mu, W.reach, port.q, v, poleNear(port.pole, unit(v)), out); if (!g) return null;
    const t = out ? te + g.dt : te - g.dt, gap = Math.max(len(sub(g.r, o)), Math.abs(t - tg) * len(v)); o = g.r; tg = t; if (gap < 1e-3) break; if (i === 39 && gap > 1000) return null;
  }
  function solve2(r: V3, t: number) { return out ? lambert(mu, r, M, tm - t, pole) : lambert(mu, M, r, t - tm, pole); }
  s = sys.from(frame, W.id, tg); l = solve2(add(s.r, o), tg); if (!l) return null;
  const way = through(mu, { r: M, v: l[out ? 1 : 0] }, tm), h = through(W.mu, { r: o, v: sub(l[out ? 0 : 1], s.v) }, tg), near_: Leg = { frame: W.id, path: h, t0: out ? h.tp : tg, t1: out ? tg : h.tp }, main = lay(way, tg);
  return { v: l[out ? 1 : 0], legs: out ? [near_, main] : [main, near_], kicks: pass ? [] : [out ? kick(W.id, h.tp, parking(h, port.far), h, why) : kick(W.id, h.tp, h, parking(h, port.far), why)] };
}
/** The frame a port's outer path is written in when the way goes on to frame `other`. */
const outer = (sys: System, p: Port, other: string): string => { const w = sys.get(p.world); return isPath(p) || !w.parent || w.kind === 'star' || p.world === other ? p.world : w.parent; };

/**
 * Two conics about two different middles, meeting where neither pull has the better of the other: star to companion star, and out of
 * a world's reach from the middle of any path. The meeting place is found by Newton's rule on the three parts of the speed.
 */
export function meet(sys: System, a: Ask): Route | null {
  const A = isPath(a.from) ? a.from.world : outer(sys, a.from, ''), B = outer(sys, a.to, A);
  if (A === B) return null;
  const RA = sys.get(A).reach, RB = sys.get(B).reach, dt = a.arrive - a.leave, endOf = (f: string, p: Port, t: number): V3 => p.world === f ? (isPath(p) ? atT(p.path, t).r : [0, 0, 0]) : sys.from(f, p.world, t).r;
  const child = sys.get(A).parent === B, k0 = child ? 0 : clamp(RA / (RA + RB), 0.1, 0.9);
  let tm = a.leave + dt * (child ? clamp(RA / Math.max(RA * 2, len(sub(sys.from(B, a.to.world, a.arrive).r, sys.from(B, A, a.leave).r))), 0.002, 0.6) : k0);
  let M: V3 | null = null, best: Route | null = null;
  for (let turn = 0; turn < 6; turn++) {
    const T = tm, ab = sys.from(A, B, T), f = (m: V3) => {
      const p = flank(sys, A, a.from, a.leave, m, T, a.pole, true), q = flank(sys, B, a.to, a.arrive, sub(m, ab.r), T, a.pole, false, a.pass); return p && q && { p, q, e: sub(p.v, add(ab.v, q.v)) };
    };
    if (!M) { const s = add(endOf(A, a.from, a.leave), [0, 0, 0]), e = add(sys.from(A, B, a.arrive).r, endOf(B, a.to, a.arrive)); M = child ? scale(unit(sub(e, s)), RA) : add(s, sub(e, s), (T - a.leave) / dt); }
    let now = f(M), h = 1e-5 * len(M);
    for (let i = 0; now && i < 40 && len(now.e) > 1e-7; i++) {
      const J: V3[] = []; for (let c = 0; c < 3; c++) { const m: V3 = [...M!]; m[c]! += h; const g = f(m); if (!g) return best; J.push(scale(sub(g.e, now.e), 1 / h)); }
      const D: number = dot(J[0]!, cross(J[1]!, J[2]!)); if (!(Math.abs(D) > 0)) return best;
      const s: V3 = [dot(now.e, cross(J[1]!, J[2]!)) / -D, dot(now.e, cross(J[2]!, J[0]!)) / -D, dot(now.e, cross(J[0]!, J[1]!)) / -D];
      let k = Math.min(1, 0.5 * len(M!) / len(s)), g = null as ReturnType<typeof f>;
      for (let n = 0; n < 12; n++, k /= 2) { g = f(add(M!, s, k)); if (g && len(g.e) < len(now.e)) break; g = null; }
      if (!g) break; M = add(M!, s, k); now = g;
    }
    if (!now || len(now.e) > 1e-3) return best;
    best = { legs: [...now.p.legs, ...now.q.legs], kicks: [...now.p.kicks, ...now.q.kicks], dv: 0, miss: 0 }; best.dv = best.kicks.reduce((s, x) => s + x.dv, 0);
    const dA = len(M), dB = len(sub(M, ab.r)), off: number = child ? RA / dA : (dB / RB) / (dA / RA);
    if (Math.abs(off - 1) < 0.02) break;
    const next = a.leave + (tm - a.leave) * clamp(child ? off : Math.sqrt(off), 0.5, 2); if (!(next < a.arrive - 1e-3 * dt)) break;
    M = child ? scale(M, clamp(off, 0.5, 2)) : M; tm = next;
  }
  return best;
}

/** The path through the same two ends, but by way of a pulled point: a push there joins the two halves. */
export function pull(leg: Leg, t: number, to: V3, pole: V3): { legs: [Leg, Leg]; kicks: Kick[] } | null {
  const { frame, path } = leg, a = atT(path, leg.t0), b = atT(path, leg.t1), h = cross(a.r, a.v), side = len(h) > 0 ? h : pole;
  const p = lambert(path.mu, a.r, to, t - leg.t0, side), q = lambert(path.mu, to, b.r, leg.t1 - t, side); if (!p || !q) return null;
  const o1 = through(path.mu, { r: a.r, v: p[0] }, leg.t0), o2 = through(path.mu, { r: to, v: q[0] }, t);
  return { legs: [{ frame, path: o1, t0: leg.t0, t1: t }, { frame, path: o2, t0: t, t1: leg.t1 }], kicks: [kick(frame, leg.t0, path, o1, 'change'), kick(frame, t, o1, o2, 'change'), kick(frame, leg.t1, o2, path, 'change')] };
}
/** Turning the plane of a path at the place where both planes meet: the first such time after t. */
export function replane(frame: string, o: Elements, pole: V3, t: number): Kick | null {
  if (o.e >= 1) return null;
  const W = axes(o)[2], n = unit(pole), line = cross(W, n); if (len(line) < 1e-9) return null;
  const [P, Q] = axes(o), T = period(o); let best: Kick | null = null;
  for (const s of [1, -1]) {
    const f = atan2(s * dot(line, Q), s * dot(line, P)), E = atan2(Math.sqrt(1 - o.e * o.e) * sin(f), o.e + cos(f)), x = E / Math.sqrt((1 - o.e) / o.q);
    let at = o.tp + timeOf(o.mu, o.q, o.e, x); at += Math.ceil((t - at) / T) * T;
    const a = atT(o, at), v = spin(a.v, unit(a.r), atan2(dot(cross(W, n), unit(a.r)), dot(W, n))), k = kick(frame, at, o, through(o.mu, { r: a.r, v }, at), 'plane');
    if (!best || k.dv < best.dv || (k.dv < best.dv * 1.0001 && at < best.at)) best = k;
  }
  return best;
}
