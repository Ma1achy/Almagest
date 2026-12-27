/** A body more in a system: which edits put it there, how near and far it may go, and whether all would last with it. */
import * as det from '../det';
import { AU, bodyOf, luminosity, massOf, pairOf, stars, starsUnder, type StarSystem } from './record';
import { edited, type Edits } from './edit';
import { room, trouble } from './orbits/stable';

export type Added = 'planet' | 'moon' | 'twin' | 'ring' | 'belt' | 'star';
/** `at`: the edits for a distance in m. A ring has no distance. */
export interface Place { id: string; about: string; range: [number, number] | null; at(a: number): Edits }

/** Distance at which a world gets the Earth's light, m. */
const mild = (s: StarSystem, about: string) => AU * Math.sqrt(Math.max(1e-6, starsUnder(s, about).reduce((a, b) => a + luminosity(b), 0) / 3.828e26));

/** Where the next body of a kind belongs, seen from the body one is at; null where it cannot be. */
export function placeFor(s: StarSystem, kind: Added, near: string): Place | null {
  let up = bodyOf(s, near);
  while (up?.about && up.kind !== 'planet' && bodyOf(s, up.about)) up = bodyOf(s, up.about);
  const planet = up?.kind === 'planet' ? up : null, host = planet?.about ?? (pairOf(s, near) || bodyOf(s, near)?.kind === 'star' ? near : stars(s)[0]!.id);
  if (kind === 'ring') return planet && !planet.ring ? { id: planet.id, about: planet.id, range: null, at: () => ({ [planet.id + '.ring.depth']: .5 }) } : null;
  if (kind === 'moon' || kind === 'twin') {
    const letter = planet && [...'abcdefghijklmnop'].find(c => !bodyOf(s, `${planet.id}-${c}`));
    if (!planet || !letter) return null;
    const id = `${planet.id}-${letter}`, hold = planet.orbit!.a * (1 - planet.orbit!.e) * det.cbrt(planet.mass / (3 * massOf(s, planet.about!)));
    return { id, about: planet.id, range: [1.6 * planet.radius, .9 * hold], at: a => ({ ['+' + id]: kind, [id + '.orbit.a']: a }) };
  }
  if (kind === 'star') return s.spec.fed || stars(s).length > 1 ? null : { id: 'B', about: 'AB', range: [.02 * AU, 5000 * AU], at: a => ({ '+B': 'star', 'AB.orbit.a': a }) };
  const [lo, hi] = room(s, host), range: [number, number] = [Math.max(1.05 * lo, .01 * mild(s, host)), Math.min(.95 * hi, 200 * AU)];
  if (!(range[1] > range[0])) return null;
  if (kind === 'belt') {
    let n = 1; while (s.belts.some(b => b.id === `${host}~${n}`)) n++;
    const id = `${host}~${n}`; return { id, about: host, range, at: a => ({ ['+' + id]: a }) };
  }
  const n = 1 + Math.max(0, ...s.bodies.map(b => Number(/^[A-F]+(\d+)$/.exec(b.id)?.[1] ?? 0))), id = `${host}${n}`;
  return n > 99 ? null : { id, about: host, range, at: a => ({ ['+' + id]: 'planet', [id + '.orbit.a']: a }) };
}
/** Would something not last that lasted before? */
export function unsettled(before: StarSystem, after: StarSystem): boolean { const was = new Set(trouble(before)); return trouble(after).some(t => !was.has(t)); }
/** A distance to begin with: the nearest to a good one at which all lasts, one that is `seen` before any other; the good one itself where none does. */
export function begin(s: StarSystem, p: Place, seen: (a: number) => boolean = () => true): number {
  if (!p.range) return 0;
  const [lo, hi] = p.range.map(det.log) as [number, number], own = p.id.includes('-') || p.id === 'B', good = own ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, det.log(mild(s, p.about))));
  let calm: number | null = null;
  for (let k = 0; k <= 60; k++) for (const d of k ? [1, -1] : [1]) {
    const x = good + d * k * (hi - lo) / 60; if (x < lo || x > hi) continue;
    const a = det.exp(x), there = seen(a); if (calm !== null && !there || unsettled(s, edited(s, p.at(a)))) continue;
    if (there) return a; calm = a;
  }
  return calm ?? det.exp(good);
}
