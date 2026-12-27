/**
 * Which layouts last. Asked once, while a system is made or edited; afterwards every orbit is a fixed ellipse. Stars and planets by the fits of
 * Holman and Wiegert 1999 and Mardling and Aarseth 2001; planets among themselves by their spacing and by Laskar and Petit 2017: the swings a system can
 * ever get (its angular momentum deficit) must not be enough to bring two neighbours together.
 */
import { pow, cos } from '../../det';
import { bodyOf, massOf, pairOf, type Body, type Orbit, type StarSystem } from '../record';

/** Widest lasting orbit round one star of a pair, over the pair's size; mu: the other star's share of the mass. */
export const roundOne = (mu: number, e: number) => Math.max(0, .464 - .38 * mu - .631 * e + .586 * mu * e + .15 * e * e - .198 * mu * e * e);
/** Closest lasting orbit round both, over the pair's size; mu: the lighter star's share. */
export const roundBoth = (mu: number, e: number) => 1.6 + 5.1 * e - 2.22 * e * e + 4.12 * mu - 4.27 * e * mu - 5.09 * mu * mu + 4.61 * e * e * mu * mu;
/** Least ratio of an outer pair's orbit to an inner one's; q: the outer mass over the inner pair's. Tilt counted as none, the strictest case. */
export const threeStars = (q: number, e: number) => 2.8 / (1 - e) * pow((1 + q) * (1 + e) / Math.sqrt(1 - e), .4);

/** Two neighbours' distance, over the Hill radius they share. */
export const hill = (m1: number, m2: number, a1: number, a2: number, host: number) => (a1 + a2) / 2 * pow((m1 + m2) / (3 * host), 1 / 3);

const momentum = (m: number, a: number) => m * Math.sqrt(a);
/** The least swing, over the outer one's momentum, with which two orbits touch: a = a1 / a2, g = m1 / m2. */
export function touching(a: number, g: number): number {
  let least = Infinity;
  for (let i = 0; i <= 64; i++) {
    const e1 = i / 64, e2 = 1 - a * (1 + e1);
    if (e2 < 0) break;
    least = Math.min(least, g * Math.sqrt(a) * (1 - Math.sqrt(1 - e1 * e1)) + 1 - Math.sqrt(1 - e2 * e2));
  }
  return least;
}
export interface Lane { mass: number; orbit: Orbit }
/** The swings of all, in units of mass x root of size; tilts count from the common plane. */
export const swing = (all: readonly Lane[]) => all.reduce((s, { mass, orbit: o }) => s + momentum(mass, o.a) * (1 - Math.sqrt(1 - o.e * o.e) * cos(o.inc)), 0);
/** The first pair of neighbours (by size of orbit) that would not last round `host`, or -1. `least`: distance they keep in Hill radii. */
export function crowded(all: readonly Lane[], host: number, least = 8): number {
  const total = swing(all);
  for (let i = 0; i + 1 < all.length; i++) {
    const p = all[i]!, q = all[i + 1]!, h = hill(p.mass, q.mass, p.orbit.a, q.orbit.a, host);
    if (q.orbit.a * (1 - q.orbit.e) - p.orbit.a * (1 + p.orbit.e) < least * h * .75 || q.orbit.a - p.orbit.a < least * h) return i;
    if (total / momentum(q.mass, q.orbit.a) > touching(p.orbit.a / q.orbit.a, p.mass / q.mass)) return i;
  }
  return -1;
}

/** The inner and outer ends of what lasts round a star or pair, m. */
export function room(s: StarSystem, id: string): [number, number] {
  const own = pairOf(s, id);
  let inner = 0, outer = Infinity;
  if (own) { const a = massOf(s, own.members[0]), b = massOf(s, own.members[1]); inner = roundBoth(Math.min(a, b) / (a + b), own.orbit.e) * own.orbit.a; }
  else inner = 3 * (bodyOf(s, id)?.radius ?? 0);
  for (let at = id, up = s.pairs.find(p => p.members.includes(at)); up; at = up.id, up = s.pairs.find(p => p.members.includes(at))) {
    const m = massOf(s, at), all = massOf(s, up.id);
    outer = Math.min(outer, roundOne((all - m) / all, up.orbit.e) * up.orbit.a);
  }
  return [inner, outer];
}

/** What in a system would not last, in words; empty when all does. Comets are guests and are not asked. */
export function trouble(s: StarSystem): string[] {
  const out: string[] = [], name = (b: Body) => b.name;
  for (const p of s.pairs) for (const m of p.members) {
    const inner = pairOf(s, m);
    if (inner && p.orbit.a / inner.orbit.a < threeStars((massOf(s, p.id) - massOf(s, m)) / massOf(s, m), p.orbit.e)) out.push(`${m} and its company are too close to each other`);
  }
  for (const host of [...s.bodies.map(b => b.id), ...s.pairs.map(p => p.id)]) {
    const near = s.bodies.filter(b => b.about === host && b.orbit && (b.kind === 'planet' || b.kind === 'moon')).sort((a, b) => a.orbit!.a - b.orbit!.a);
    if (!near.length) continue;
    const h = bodyOf(s, host), planet = h && h.kind !== 'star';
    const [lo, hi] = planet ? [h.radius * 1.5, .45 * h.orbit!.a * (1 - h.orbit!.e) * pow(h.mass / (3 * massOf(s, h.about!)), 1 / 3)] : room(s, host);
    for (const b of near) {
      if (b.orbit!.a * (1 - b.orbit!.e) < lo) out.push(`${name(b)} comes too close to what it goes round`);
      if (b.orbit!.a * (1 + b.orbit!.e) > hi) out.push(`${name(b)} goes out too far to be held`);
    }
    // Caught moons, dark and light, are taken as strays that pass one another by.
    const kept = near.filter(b => b.kind === 'planet' || b.make !== 'soot').map(b => ({ mass: b.mass + (planet ? 0 : s.bodies.reduce((a, m) => a + (m.about === b.id && m.twin ? m.mass : 0), 0)), orbit: b.orbit!, name: name(b) })), i = crowded(kept, massOf(s, host), planet ? 5 : 6);
    if (i >= 0) out.push(`${kept[i]!.name} and ${kept[i + 1]!.name} would disturb each other`);
  }
  return out;
}
