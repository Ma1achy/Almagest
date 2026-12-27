// What a path sees, worked out ahead from places and light alone. The path is walked in steps that are small against every world's turn
// across the sky; each thing that begins or ends between two steps is then found by halving.
import { cos } from '../universe/det';
import { crossings } from './clear';
import { along, pieceAt, type AnyPiece, type Burn, type Coast, type EventKind, type JourneyEvent } from './record';
import type { System, World } from './system';
import { add, angle, asin, clamp, dot, len, PI, scale, sub, unit, type V3 } from './orbits/vec';

/** Where everything is, seen by the traveller, at t. */
export interface Sight { t: number; frame: string; /** Traveller in the frame. */ r: V3; v: V3; /** Every solid world: direction with length, its speed, and distance. */ to: Map<string, { r: V3; v: V3; d: number }> }
export function sight(sys: System, list: AnyPiece[], t: number, only?: string[]): Sight {
  const p = pieceAt({ pieces: list }, t), s = along(p, t, sys), to = new Map<string, { r: V3; v: V3; d: number }>();
  for (const id of only ?? sys.worlds.keys()) { if (sys.get(id).kind === 'middle') continue; const o = sys.from(p.frame, id, t), r = sub(o.r, s.r); to.set(id, { r, v: sub(o.v, s.v), d: len(r) }); }
  return { t, frame: p.frame, r: s.r, v: s.v, to };
}
/** Half the angle a world fills. */
export const size = (R: number, d: number) => d > R ? asin(R / d) : PI / 2;
/** Steps along the path: a world turns or swells by at most `fine` between two of them. */
export function walk(sys: System, list: AnyPiece[], fine = 0.05): Sight[] {
  const out: Sight[] = [], end = list[list.length - 1]!.t1;
  for (const p of list) {
    let t = p.t0; const most = (p.t1 - p.t0) / 6;
    while (t < p.t1 - 1e-6 * (p.t1 - p.t0)) {
      const s = sight(sys, [p], t); out.push(s); let h = most;
      for (const [id, w] of s.to) { const R = sys.get(id).radius, near = Math.max(w.d - R * 0.8, R * 0.05); if (R / w.d > 0.002) h = Math.min(h, fine * near / Math.max(len(w.v), 1e-3)); }
      t += Math.max(h, (p.t1 - p.t0) / 4000);
    }
  }
  out.push(sight(sys, list, end)); return out;
}

/** Everything worth naming, in order. `quiet` leaves out what is only of use to a map. */
export function events(sys: System, list: AnyPiece[], steps = walk(sys, list)): JourneyEvent[] {
  const out: JourneyEvent[] = [], T0 = list[0]!.t0, T1 = list[list.length - 1]!.t1, star = brightest(sys), sun = star?.id ?? '';
  const say = (kind: EventKind, t: number, lasts: number, at: string, worth: number, says: string, more: Partial<JourneyEvent> = {}) => { if (t >= T0 && t <= T1) out.push({ kind, t, lasts, at, worth: clamp(worth, 0, 1), says, ...more }); };
  const name = (id: string) => sys.get(id).name;
  for (const p of list) {
    if (p.kind === 'burn') { const b = p as Burn, first = !out.some(e => e.kind === 'leave'); if (b.dv > 5) say(first ? 'leave' : 'burn', b.at, b.t1 - b.t0, b.frame, first ? 0.35 : 0.3, `${b.name ?? 'Burn'}, ${speed(b.dv)}`); }
    if (p.kind === 'ground') { const up = list.indexOf(p) === 0; say(up ? 'leave' : 'land', up ? p.t0 : p.t1, (p.t1 - p.t0) * 0.5, p.frame, 0.9, up ? `Lift-off from ${name(p.frame)}` : `Landing on ${name(p.frame)}`); }
    for (const c of crossings(sys, p)) { const w = sys.get(c.world); say(c.ring && !c.open ? 'rings' : 'gap', c.t, Math.max(20, 0.12 * w.radius / Math.max(c.speed, 1)), c.world, c.radius > w.rings!.at(-1)!.outer ? 0.75 : 1, `Crossing the ring plane ${c.where}`, { size: 1 }); }
  }
  for (let i = 1; i < list.length; i++) { const a = list[i - 1]!, b = list[i]!; if (a.frame !== b.frame) { const into = sys.get(b.frame).parent === a.frame; say(into ? 'enter' : 'exit', b.t0, 0, into ? b.frame : a.frame, 0.05, into ? `${name(b.frame)} takes hold` : `${name(a.frame)} lets go`); } }
  /** The time between two steps where f changes sign. */
  const root = (f: (s: Sight) => number, a: Sight, b: Sight, only: string[]) => { let l = a.t, r = b.t; const s0 = f(a); for (let k = 0; k < 40; k++) { const m = (l + r) / 2; if (f(sight(sys, list, m, only)) * s0 > 0) l = m; else r = m; } return (l + r) / 2; };
  const solid = [...sys.worlds.values()].filter(w => w.kind !== 'middle' && w.kind !== 'star');
  // Things coming out from behind, or going behind, the edge of a world.
  for (const b of solid) for (const c of sys.worlds.values()) {
    if (c.id === b.id || c.kind === 'middle') continue;
    const past = (s: Sight) => { const x = s.to.get(b.id)!, y = s.to.get(c.id)!; return angle(x.r, y.r) - size(b.radius, x.d); }, only = [b.id, c.id];
    for (let i = 1; i < steps.length; i++) {
      const p = steps[i - 1]!, q = steps[i]!, x = q.to.get(b.id)!, y = q.to.get(c.id)!; if (y.d < x.d || x.d < b.radius * 0.99) continue;
      const fb = size(b.radius, x.d), fc = size(c.radius, y.d); if (fb < 0.004) continue;
      const f0 = past(p), f1 = past(q); if (f0 * f1 >= 0) continue;
      const t = root(past, p, q, only), up = f1 > 0, rate = Math.abs(f1 - f0) / (q.t - p.t), lasts = Math.max(2.5 * fc, 0.035) / Math.max(rate, 1e-12);
      if (c.kind === 'star') {
        const near = clamp(fb / 0.5, 0, 1);
        if (fb > 0.12) say(up ? 'sunrise' : 'sunset', t, lasts, b.id, (up ? 0.65 : 0.5) + 0.2 * near + (b.air ? 0.15 : 0), up ? `${c.name} rises over ${b.name}` : `${c.name} sets behind ${b.name}`, { with: c.id, size: 2 * fb });
        else if (fb > 0.5 * fc) say('eclipse', t, lasts, b.id, 0.45 + 2 * fb, up ? `${c.name} comes out from behind ${b.name}` : `${b.name} covers ${c.name}`, { with: c.id, size: 2 * fb });
      } else if (fc > 0.003 && fb > 0.1 && up) { const lit = (1 + cos(angle(scale(y.r, -1), sub(q.to.get(sun)?.r ?? [1, 0, 0], y.r)))) / 2; if (lit > 0.05) say('rise', t, lasts, b.id, 0.45 + clamp(fc * 5, 0, 0.45) * Math.sqrt(lit), `${c.name} rises over ${b.name}`, { with: c.id, size: 2 * fc }); }
    }
  }
  // Closest points, crescents, long shadows, aurora and storms below.
  for (const b of solid) {
    const ds = steps.map(s => s.to.get(b.id)!.d), sunAt = (s: Sight) => angle(scale(s.to.get(b.id)!.r, -1), sub(s.to.get(sun)?.r ?? [1, 0, 0], s.to.get(b.id)!.r));
    for (let i = 1; i < steps.length - 1; i++) {
      if (!(ds[i]! <= ds[i - 1]! && ds[i]! < ds[i + 1]!)) continue; const f = size(b.radius, ds[i]!); if (f < 0.02) continue;
      const p = pieceAt({ pieces: list }, steps[i]!.t), path = p.kind === 'coast' ? (p as Coast).path : null; if (path && p.frame === b.id && path.e < 0.2) continue;
      let l = steps[i - 1]!.t, r = steps[i + 1]!.t; for (let k = 0; k < 60; k++) { const a = l + (r - l) / 3, c = r - (r - l) / 3; if (sight(sys, list, a, [b.id]).to.get(b.id)!.d < sight(sys, list, c, [b.id]).to.get(b.id)!.d) r = c; else l = a; }
      const s = sight(sys, list, l, [b.id]).to.get(b.id)!, h = s.d - b.radius; say('closest', l, 0.6 * h / Math.max(len(s.v), 1), b.id, 0.35 + 0.6 * f, `Closest to ${b.name}, ${far(h)} up`, { size: 2 * f });
    }
    let from = -1, best = 0, at = 0;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!, f = size(b.radius, ds[i]!), a = sunAt(s), on = a > 2.1 && a < 3.05 && f > 0.03 && f < 1.0 ? f * (a - 2) : 0;
      if (on > 0 && from < 0) { from = i; best = 0; } if (on > best) { best = on; at = i; }
      if (from >= 0 && (on === 0 || i === steps.length - 1)) { say('crescent', steps[at]!.t, (steps[Math.max(from, i - 1)]!.t - steps[from]!.t) * 0.5, b.id, 0.5 + clamp(best, 0, 0.35), `${b.name} as a thin crescent`, { size: 2 * size(b.radius, ds[at]!) }); from = -1; }
    }
    const low = b.radius * (b.kind === 'giant' ? 1.2 : 1), night = (s: Sight) => sunAt(s) - 85 / 180 * PI;
    for (let i = 1; i < steps.length; i++) {
      const p = steps[i - 1]!, q = steps[i]!, h = ds[i]! - b.radius; if (h > low || h < 0) continue;
      const a = night(p), c = night(q); if (a * c >= 0) continue; const t = root(night, p, q, [b.id, sun]);
      say('shadows', t, 0.16 * b.radius / Math.max(len(q.to.get(b.id)!.v), 1), b.id, 0.55 + 0.2 * (1 - h / low), c < 0 ? `Morning light and long shadows on ${b.name}` : `Evening shadows on ${b.name}`);
    }
    const spot = (s: Sight, dir: V3) => { const w = s.to.get(b.id)!, g = add(w.r, dir, b.radius); return { d: len(g), up: -dot(unit(g), dir) }; };
    if (b.storm || b.aurora) {
      const g = (s: Sight, lat: number, lon: number) => unit(sys.spot(b.id, lat, lon, 0, s.t).r);
      const watchFor = (kind: EventKind, dir: (s: Sight) => V3, w: number, day: boolean, says: string) => {
        let top = 0, k = 0; for (let i = 0; i < steps.length; i++) { const s = steps[i]!, D = dir(s), e = spot(s, D), sunUp = dot(D, unit(sub(s.to.get(sun)?.r ?? [1, 0, 0], s.to.get(b.id)!.r))); const v = e.up > 0.05 && (day ? sunUp > 0.02 : sunUp < -0.1) ? clamp(w / e.d, 0, 1) * Math.sqrt(e.up) : 0; if (v > top) { top = v; k = i; } }
        if (top > 0.12) say(kind, steps[k]!.t, 0.5 * b.radius / Math.max(len(steps[k]!.to.get(b.id)!.v), 1), b.id, 0.45 + 0.5 * top, says, { size: top }); };
      if (b.storm) watchFor('storm', s => g(s, b.storm!.lat, b.storm!.lon), b.storm.size, true, `Over ${b.storm.name} on ${b.name}`);
      if (b.aurora) for (const s of [1, -1]) watchFor('aurora', x => { const w = x.to.get(b.id)!, me = unit(scale(w.r, -1)), z = unit(b.pole), e = unit(add(me, z, -dot(me, z))); return unit(add(scale(z, s * 0.92), e, 0.39)); }, b.radius * 0.5, false, `Aurora round the ${s > 0 ? 'north' : 'south'} of ${b.name}`);
    }
  }
  const last = list[list.length - 1]!; if (last.kind !== 'ground') { const w = sys.get(last.frame); say('arrive', lastBurn(list) ?? last.t1, 60, w.id, 0.6, `In orbit round ${w.name}`); }
  return tidy(out);
}
const lastBurn = (l: AnyPiece[]) => { for (let i = l.length - 1; i > 0; i--) if (l[i]!.kind === 'burn') return l[i]!.t1; return null; };
/** In order of time, without a second mention of the same thing at the same moment. */
function tidy(e: JourneyEvent[]) { e.sort((a, b) => a.t - b.t || (a.kind < b.kind ? -1 : 1)); return e.filter((x, i) => !e.some((y, k) => k < i && y.kind === x.kind && y.at === x.at && Math.abs(x.t - y.t) < 0.5 * Math.max(x.lasts, y.lasts))); }
export function brightest(sys: System): World | undefined { return sys.stars().sort((a, b) => (b.light ?? 0) - (a.light ?? 0) || (a.id < b.id ? -1 : 1))[0]; }
const speed = (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)} km/s` : `${Math.round(v)} m/s`;
/** A length in plain words. */
export const far = (m: number) => m >= 1e9 ? `${(m / 1e9).toFixed(1)} million km` : m >= 1e6 ? `${(Math.round(m / 1e5) * 100).toLocaleString('en')} km` : m >= 1e4 ? `${Math.round(m / 1e3)} km` : m >= 1e3 ? `${(m / 1e3).toFixed(1)} km` : `${Math.round(m)} m`;
