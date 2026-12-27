/**
 * Which worlds have craft going round them, and on which way: a rule on the one chain of seeds (core/chain.ts), so that a visitor meets the same station at the same world, at any moment of the clock.
 * Causes first: somebody must be able to live there or in the next world, the way must lie over the air and well inside the world's hold, and the sunlight and shadow on it give the station its wings.
 * What it is made of is the business of a kind; this gives it a seed and its place.
 */
import { LEAF_OXYGEN, oxygenHistory, PEOPLE_AGE_GYR } from '../../universe/systems/air/oxygen';
import { byName, childOf, draw } from '../../core/chain';
import type { LaidRecord } from '../../engine/worlds/scene';
import type { V3 } from '../../core/matter/types';
import { onOrbit } from '../made/orbit';
import { luminosity, massOf, worldSeed, type Body, type StarSystem } from '../../universe/systems/record';

/** OURS: of the neighbours of a world with a people, the share where one meets their ships. */
export const VISITED = 0.35;
export interface Round { kind: 'space-station' | 'space-ship'; seed: number; heightM: number; incRad: number; node: number; phase: number; /** Sunlight, W/m2, and share of a turn in the world's shadow. */ sunWm2: number; shade: number }

export const homely = (s: StarSystem, b: Body): boolean => b.make === 'sea' && b.warmth > 262 && b.warmth < 318 && b.air > 2e4 && b.air < 5e5 && s.spec.age > PEOPLE_AGE_GYR
  && oxygenHistory(worldSeed(s, b), s.spec.age).o2 > LEAF_OXYGEN;
/** Who is up there follows from who lives below. That is a draw as long as no world has a record of its settlements; then their people and its time are read from there. */
const lives = (s: StarSystem, b: Body): boolean => b.carries?.peoples !== undefined && homely(s, b);

const starOf = (s: StarSystem, b: Body): { light: number; away: number; mass: number } => {
  let x: Body = b, away = 0, mass = 0;
  // Up over what it goes round to a star or a pair of them.
  for (let i = 0; i < 6 && x.orbit && x.about; i++) { away = x.orbit.a; mass = massOf(s, x.about); const next = s.bodies.find(q => q.id === x.about); if (!next || next.kind === 'star') break; x = next; }
  return { light: s.bodies.filter(q => q.kind === 'star').reduce((a, q) => a + luminosity(q), 0), away, mass };
};
const K_B = 1.380649e-23, U = 1.66054e-27, G = 6.6743e-11;
/** Between these heights a way holds: over the last of the air, and within a fifth of the reach in which the world and not its star has the hold. Null: there is no room. */
export function room(s: StarSystem, b: Body): [low: number, high: number] | null {
  const g = G * b.mass / b.radius ** 2, scale = b.air > 1 ? K_B * Math.max(b.warmth, 60) / ((b.make === 'giant' || b.make === 'neptune' ? 2.3 : 30) * U * g) : 0;
  const around = b.about && b.orbit ? b.orbit.a * (1 - b.orbit.e) * Math.cbrt(b.mass / (3 * massOf(s, b.about))) : Infinity;
  const low = Math.max(45 * scale, 0.015 * b.radius, 2e4), high = Math.min(0.2 * around - b.radius, (b.ring ? 0.95 * b.ring.inner : Infinity) - b.radius, 6 * low);
  return high > 1.05 * low ? [low, high] : null;
}
const kept = new WeakMap<StarSystem, Map<Body, readonly Round[]>>(), NONE: readonly Round[] = [];
/** Which worlds have a people, the bodies say (`carries`, universe/common.ts): none unless the universe's setting is raised. */
export function roundsOf(s: StarSystem, b: Body): readonly Round[] {
  let own = kept.get(s); if (!own) kept.set(s, own = new Map()); const had = own.get(b); if (had) return had;
  if (!s.bodies.some(x => lives(s, x))) { own.set(b, NONE); return NONE; }
  const at = b.kind === 'star' || b.kind === 'comet' ? null : room(s, b), out: Round[] = [];
  if (at) {
    const makers = childOf(worldSeed(s, b), 'community'), { light, away } = starOf(s, b), sunWm2 = away ? light / (4 * Math.PI * away * away) : 0;
    const put = (kind: Round['kind'], n: number) => {
      const seed = childOf(byName(makers, 'species', kind), 'individual', n), u = (q: string) => draw(seed, `craft.${q}`), heightM = at[0] * (at[1] / at[0]) ** u('height');
      // Nearly round the equator is cheap, over the poles sees all: most lie between.
      out.push({ kind, seed, heightM, incRad: 1.1 * u('tilt') ** 0.7, node: 2 * Math.PI * u('node'), phase: u('phase'), sunWm2, shade: Math.asin(b.radius / (b.radius + heightM)) / Math.PI });
    };
    if (lives(s, b)) { const n = 1 + Math.floor(2.4 * draw(makers, 'craft.stations')); for (let i = 0; i < n; i++) put('space-station', i); put('space-ship', 0); }
    else if (s.bodies.some(x => x !== b && lives(s, x)) && draw(makers, 'craft.visited') < VISITED) put('space-ship', 0);
  }
  own.set(b, out); return out;
}
/** As records of the scene for the kinds that make them. */
export const roundsLaid = (s: StarSystem, b: Body, flip: (v: readonly number[]) => V3): LaidRecord[] => roundsOf(s, b).map((r): LaidRecord => {
  const { turn, way } = onOrbit(s, b.id, '', { heightM: r.heightM, incRad: r.incRad, node: r.node, phase: r.phase }, flip, r.kind === 'space-station' ? 'station' : 'ship');
  return { kind: r.kind, line: JSON.stringify({ seed: r.seed, sunWm2: r.sunWm2, shade: r.shade }), body: b.id, offset: [0, 0, 0], turn: turn as LaidRecord['turn'], way: way as LaidRecord['way'] };
});
