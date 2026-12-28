import { hillFraction } from '../../../core/physics/orbits/roche';
/**
 * Which layouts last. Asked once, while a system is made or edited; afterwards every orbit is a fixed ellipse. Stars and planets by the fits of
 * Holman and Wiegert 1999 and Mardling and Aarseth 2001; planets among themselves by their spacing and by Laskar and Petit 2017: the swings a system can
 * ever get (its angular momentum deficit) must not be enough to bring two neighbours together.
 */
import { roundBoth, roundOne, threeStars, crowded } from '../../../core/physics/orbits/stability';
import { bodyOf, massOf, pairOf, type Body, type StarSystem } from '../record';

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
    const [lo, hi] = planet ? [h.radius * 1.5, .45 * h.orbit!.a * hillFraction(h.mass / massOf(s, h.about!), h.orbit!.e)] : room(s, host);
    for (const b of near) {
      if (b.orbit!.a * (1 - b.orbit!.e) < lo) out.push(`${name(b)} comes too close to what it goes round`);
      if (b.orbit!.a * (1 + b.orbit!.e) > hi) out.push(`${name(b)} goes out too far to be held`);
    }
    const kept = near.filter(b => b.kind === 'planet' || b.make !== 'soot').map(b => ({ mass: b.mass + (planet ? 0 : s.bodies.reduce((a, m) => a + (m.about === b.id && m.twin ? m.mass : 0), 0)), orbit: b.orbit!, name: name(b) })), i = crowded(kept, massOf(s, host), planet ? 5 : 6);
    if (i >= 0) out.push(`${kept[i]!.name} and ${kept[i + 1]!.name} would disturb each other`);
  }
  return out;
}
