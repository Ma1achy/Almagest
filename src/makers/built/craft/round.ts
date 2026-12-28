import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { hillFraction } from '../../../core/physics/orbits/roche';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import { surfaceGas } from '../../../universe/systems/air/surface';
import { noteFault } from '../../../core/workers/spawn';
import { LEAF_OXYGEN, oxygenHistory, PEOPLE_AGE_GYR } from '../../../universe/systems/air/oxygen';
import { byName, childOf, draw } from '../../../core/random/chain';
import type { LaidRecord } from '../../shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { onOrbit } from '../made/orbit';
import { gravity, luminosity, massOf, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';

// source: ESTIMATE, share of neighbours visited by ships
export const VISITED = 0.35;
export interface Round { kind: 'space-station' | 'space-ship'; seed: number; heightM: number; incRad: number; node: number; phase: number;   sunWm2: number; shade: number }

export const homely = (s: StarSystem, b: Body): boolean => b.make === 'sea' && b.warmth > 262 && b.warmth < 318 && b.air > 2e4 && b.air < 5e5 && s.spec.age > PEOPLE_AGE_GYR
  && oxygenHistory(worldSeed(s, b), s.spec.age).o2 > LEAF_OXYGEN;
const lives = (s: StarSystem, b: Body): boolean => b.carries?.peoples !== undefined && homely(s, b);

const starOf = (s: StarSystem, b: Body): { light: number; away: number; mass: number } => {
  let x: Body = b, away = 0, mass = 0;
  for (let i = 0; i < 6 && x.orbit && x.about; i++) { away = x.orbit.a; mass = massOf(s, x.about); const next = s.bodies.find(q => q.id === x.about); if (!next || next.kind === 'star') break; x = next; }
  return { light: s.bodies.filter(q => q.kind === 'star').reduce((a, q) => a + luminosity(q), 0), away, mass };
};
export function room(s: StarSystem, b: Body): [low: number, high: number] | null {
  const scale = b.air > 1 ? gasScaleM(surfaceGas(b), gravity(b)) : 0;
  const around = b.about && b.orbit ? b.orbit.a * hillFraction(b.mass / massOf(s, b.about), b.orbit.e) : Infinity;
  const low = Math.max(45 * scale, 0.015 * b.radius, 2e4), high = Math.min(0.2 * around - b.radius, (b.ring ? 0.95 * b.ring.inner : Infinity) - b.radius, 6 * low);
  return high > 1.05 * low ? [low, high] : null;
}
const kept = new WeakMap<StarSystem, Map<Body, readonly Round[]>>(), NONE: readonly Round[] = [];
export function roundsOf(s: StarSystem, b: Body): readonly Round[] {
  let own = kept.get(s); if (!own) kept.set(s, own = new Map()); const had = own.get(b); if (had) return had;
  if (!s.bodies.some(x => lives(s, x))) { own.set(b, NONE); return NONE; }
  const at = b.kind === 'star' || b.kind === 'comet' ? null : room(s, b), out: Round[] = [];
  if (at) {
    const makers = childOf(worldSeed(s, b), 'community'), { light, away } = starOf(s, b), sunWm2 = away ? irradianceWm2(light, away) : 0;
    const put = (kind: Round['kind'], n: number) => {
      const seed = childOf(byName(makers, 'species', kind), 'individual', n), u = (q: string) => draw(seed, `craft.${q}`), heightM = at[0] * (at[1] / at[0]) ** u('height');
      out.push({ kind, seed, heightM, incRad: 1.1 * u('tilt') ** 0.7, node: 2 * Math.PI * u('node'), phase: u('phase'), sunWm2, shade: Math.asin(b.radius / (b.radius + heightM)) / Math.PI });
    };
    if (lives(s, b)) { const n = 1 + Math.floor(2.4 * draw(makers, 'craft.stations')); for (let i = 0; i < n; i++) put('space-station', i); put('space-ship', 0); }
    else if (s.bodies.some(x => x !== b && lives(s, x)) && draw(makers, 'craft.visited') < VISITED) put('space-ship', 0);
  }
  own.set(b, out); return out;
}
export const roundsLaid = (s: StarSystem, b: Body, flip: (v: readonly number[]) => Vector3): LaidRecord[] => roundsOf(s, b).flatMap((r): LaidRecord | [] => {
  const placed = onOrbit(s, b.id, '', { heightM: r.heightM, incRad: r.incRad, node: r.node, phase: r.phase }, flip, r.kind === 'space-station' ? 'station' : 'ship');
  if (!placed.ok) { noteFault(`No body '${placed.error.about}' to go round.`); return []; }
  const { turn, way } = placed.value;
  return { kind: r.kind, line: JSON.stringify({ seed: r.seed, sunWm2: r.sunWm2, shade: r.shade }), body: b.id, offset: [0, 0, 0], turn: turn as LaidRecord['turn'], way: way as LaidRecord['way'] };
});
