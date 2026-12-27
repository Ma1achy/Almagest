/** The ready scenes through bent and moving space: each the best picture of an old study, at that picture's eye, light and place (docs/ports/port-lensing.md), with the engine's own galaxy, stars and worlds in it. */
import { seconds, type Moment } from '../../../../universe/time/clock';
import type { BodyScene, Sphere } from '../../../worlds/scene';
import { CLUSTERS, ARCSEC, type ClusterId } from '../mass/cluster';
import { SPACES, STUDIES } from '../metric';
import { SUN_POSITION } from '../../../../makers/galaxy/catalogue/milky-way';
import { toShip } from './flight';
import type { V3 } from '../path';
import { SUN_KM, type Bent } from './scene';

const deg = Math.PI / 180, M = (suns: number) => suns * SUN_KM * 1e3;
/** Degrees from the bottom to the top of a picture that many degrees across, of this shape. */
const high = (across: number, shape: number) => 2 * Math.atan(Math.tan(across * deg / 2) * shape) / deg;
/** Of the black hole in the middle of our galaxy: that of the old pictures. */
const HEAVY = 4.3e6, SPAN = [18, 2, -1] as const, TILT = [-.75, .25, .6] as const;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (a: readonly number[]): V3 => { const l = Math.sqrt(dot(a, a)); return [a[0]! / l, a[1]! / l, a[2]! / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The old pictures' axes on the galaxy's: their galaxy's middle stood (18, 2, -1) kpc beyond the hole, its pole at (-.75, .25, .6). The scene's axes are left-handed as one sees them, the old ones were not. */
const Z = unit(TILT), X = unit(SPAN.map((v, i) => -(v - dot(SPAN, Z) * Z[i]!))), Y = cross(X, Z), turned = (v: readonly number[]): V3 => [dot(v, X), dot(v, Y), dot(v, Z)];
/** Where that hole stands, kpc from the galaxy's middle. */
export const BEFORE_GALAXY: V3 = turned(SPAN.map(v => -v));

export interface LensPlace { id: string; name: string; kind: string; note?: string; bent: Bent; /** kpc on the galaxy's axes, or beside the Sun. */ at: V3 | 'sun'; /** Seed, mass, age and stars of the system one flies through. */ system?: { seed: number; mass: number; age: number }; world?: string }
const lens = 'Bent light', fast = 'Fast flight', made = 'Hypothetical: nobody has seen one';
const hole = (id: string, name: string, spin?: V3): LensPlace => ({ id, name, kind: lens, at: BEFORE_GALAXY, bent: { kind: 'path', holes: [{ ball: 'A', suns: HEAVY, spin }], balls: [] } });
const pair = (id: string, name: string, apart: number): LensPlace => ({ id, name, kind: lens, at: BEFORE_GALAXY, bent: { kind: 'path', holes: [{ ball: 'A', suns: .6 * HEAVY }, { ball: 'B', suns: .4 * HEAVY }], group: 300, apart, balls: [] } });
const far = (id: string, name: string, which: ClusterId, note?: string): LensPlace => ({ id, name, kind: note ? 'Hypothetical lens' : lens, note, at: 'sun', bent: { kind: 'cluster', id: which, mass: 1 } });
/** Toward the galaxy's middle. */
const AHEAD = unit(SUN_POSITION.map(x => -x || 0)), flight = (id: string, name: string, speed: number, system = { seed: 7, mass: 1, age: 4.6 }): LensPlace => ({ id, name, kind: fast, at: 'sun', bent: { kind: 'flight', beta: AHEAD.map(x => x * speed || 0) as V3 }, system });
const falling = (id: string, name: string, spin: number, r: number, above: number): LensPlace => ({ id, name, kind: 'Falling in', at: 'sun', bent: { kind: 'fall', suns: HEAVY, spin, r, above } });
const ALL: readonly LensPlace[] = [
  hole('hole-before-galaxy', 'Black hole before the galaxy'), hole('spinning-hole-before-galaxy', 'Spinning hole before the galaxy', [0, 0, .9]), pair('two-holes', 'Two black holes', 14), pair('two-holes-wide', 'Two black holes, farther apart', 40),
  { id: 'star-behind-hole', name: 'Star passing behind a black hole', kind: lens, at: 'sun', bent: { kind: 'path', holes: [{ ball: 'A', suns: 10 }], balls: ['C'] } },
  far('galaxy-cluster-lens', 'Cluster of galaxies as a lens', 'cluster'), far('dark-cluster-lens', 'Cluster of dark matter alone', 'dark', 'Hypothetical: the cluster without its stars'), far('einstein-ring', 'Einstein ring', 'ring'), far('einstein-arc', 'Einstein arc', 'arc'),
  falling('fall-in', 'Falling into a black hole', 0, 8, 80), falling('fall-in-spinning', 'Falling into a spinning hole', .6, 6, 1.25 / deg),
  flight('flight-0.5', 'Flight at half the speed of light', 0.5), flight('flight-0.9', 'Flight at 0.9 of the speed of light', 0.9), flight('flight-0.99', 'Flight at 0.99 of the speed of light', 0.99),
  // The old picture's moment: the eye .2 of its own clock (10 m over light's speed) past the place nearest the station, which is seen where it was.
  ...([.9, .5] as const).map((v): LensPlace => ({ ...flight(`flight-past-station-${v}`, `Flight past a space station at ${v} of the speed of light`, v), bent: { kind: 'flight', beta: AHEAD.map(x => x * v || 0) as V3, station: { eye: [v === .9 ? .2 * v / Math.sqrt(1 - v * v) : 0, -11.5, 4.6], sun: [-.35, -.75, .5] } } })),
  // As the old picture: the ocean world as large in the picture as it was there, at 0.4 of the speed of light.
  { ...flight('flight-to-world', 'Flight at 0.4 of the speed of light to an ocean world', .4, { seed: 54, mass: 1, age: 4.6 }), world: 'A2' }, { ...flight('flight-to-world-0.9', 'Flight at 0.9 of the speed of light to an ocean world', .9, { seed: 54, mass: 1, age: 4.6 }), world: 'A2' },
  ...([.7, 2] as const).map((v): LensPlace => ({ id: `warp-${v}`, name: `Warp bubble at ${v} times light`, kind: 'Hypothetical flight', note: 'Hypothetical: it needs energy below none', at: 'sun', bent: { kind: 'warp', way: AHEAD, speed: v }, system: { seed: 7, mass: 1, age: 4.6 } })),
  // One place beside a fast hole, four ways to be there.
  ...([['rest', 'hovering'], ['carried', 'carried round'], ['turning', 'in orbit'], ['fall', 'falling']] as const).map(([stand, how]): LensPlace => ({ id: `beside-hole-${stand}`, name: `Beside a fast spinning hole, ${how}`, kind: 'Falling in', at: 'sun', bent: { kind: 'space', id: 'kerr9', r: 5, above: 90, beside: { spin: .95, stand } } })),
  ...SPACES.map((s): LensPlace => ({ id: `space-${s.id}`, name: s.name, kind: s.hypothetical ? 'Hypothetical hole' : 'Other space-time', note: s.hypothetical ? `${made}. ${s.note}` : s.note, at: 'sun', bent: { kind: 'space', id: s.id, r: 50, above: 80 } })),
  ...STUDIES.map((s): LensPlace => ({ id: `space-${s.id}`, name: s.name, kind: s.view.ball ? 'Neutron star' : 'Black holes', note: s.note, at: 'sun', bent: { kind: 'space', id: s.id, r: s.r, above: s.above } })),
];

/** Where one flies: far enough from the system's star that it is one star of many. */
const OUT: V3 = [0, 0, 1.5e13];
export const LENS_PLACES: readonly LensPlace[] = ALL.map(p => p.world && p.bent.kind === 'flight' ? { ...p, bent: { ...p.bent, world: p.world } } : p);
const dark = (id: string, position: V3, radiusM: number): Sphere => ({ id, position, radiusM, temperatureK: 2.7 });
/** The old companion: Sun-like, 47,000 GM/c^2 in radius, 190,000 behind the hole, and from which side it comes; it goes on across at the speed of a star that near. */
const STAR = { x: 1.9e5, y: 4.5e4, z: 9000, r: 47000, kelvin: 4600 };
/** What stands in such a scene, and from where it is first seen. `own`: the balls of the system itself, for those that only change how it is seen. */
export function bentScene(own: BodyScene, bent: Bent, now: Moment): BodyScene {
  const look = (eye: V3, fwd: V3, up: V3, fov: number) => ({ eye, fwd, up, fov });
  switch (bent.kind) {
    case 'path': {
      const all = bent.holes.reduce((a, h) => a + h.suns, 0), m = M(all), first = bent.holes[0]!;
      if (bent.balls.length) {
        const gone = bent.at ? seconds(now - BigInt(bent.at)) : 0, speed = 2.99792458e8 / Math.sqrt(STAR.x) / m;
        return { ...own, bent, calm: 1, spheres: [dark(first.ball, [0, 0, 0], 2 * m), { id: bent.balls[0]!, position: [STAR.x * m, (gone * speed - STAR.y) * m, STAR.z * m], radiusM: STAR.r * m, temperatureK: STAR.kelvin }], look: look([-420 * m, 0, 0], [1, 0, 0], [0, 0, 1], high(62, 640 / 1200)) };
      }
      if (bent.holes.length > 1) {
        const apart = bent.apart ?? 14, u = unit([0, 1, .35]), at = bent.holes.map((_, i) => turned(u.map(v => v * apart * (i ? .6 : -.4) * m))), wide = apart > 20;
        return { ...own, bent, spheres: bent.holes.map((h, i) => dark(h.ball, at[i]!, 2 * M(h.suns))), look: look(turned([-(wide ? 110 : 70) * m, 0, 0]), turned([1, 0, 0]), turned([0, 0, 1]), high(48, 750 / 1200)) };
      }
      return { ...own, bent, spheres: [dark(first.ball, [0, 0, 0], 2 * m)], look: look(turned([-60 * m, 0, 0]), turned([1, 0, 0]), turned([0, 0, 1]), high(70, 750 / 1200)) };
    }
    case 'cluster': { const w = CLUSTERS[bent.id].kept.wide_arcsec * ARCSEC / deg; return { ...own, bent, spheres: [dark('A', [1e10, 0, 0], 1)], look: look([0, 0, 0], [1, 0, 0], [0, 0, 1], w * 1000 / 1200) }; }
    // The eye is the middle of the scene and the hole stands before it: what the eye sees of space is in the ray, not in where it stands.
    case 'fall': return { ...own, bent, spheres: [dark('A', [-bent.r * M(bent.suns), 0, 0], 2 * M(bent.suns))], look: look([0, 0, 0], [-1, 0, 0], [0, 0, 1], high(100, .5625)) };
    case 'space': if (bent.beside) return { ...own, bent, spheres: [dark('A', [-bent.r * M(HEAVY), 0, 0], 2 * M(HEAVY))], look: look([0, 0, 0], [-1, -{ rest: .28, carried: .16, turning: -.1, fall: .1 }[bent.beside.stand], 0], [0, 0, 1], high(112, .5625)) };
      return { ...own, bent, spheres: [dark('A', [-bent.r * M(HEAVY), 0, 0], 2 * M(HEAVY))], look: look([0, 0, 0], [-1, 0, 0], [0, 0, 1], high(2 * Math.atan((STUDIES.find(s => s.id === bent.id)?.half ?? 22) / bent.r) / deg, .6)) };
    // Straight ahead, and for the bubble what one passes.
    case 'flight': {
      const w = own.spheres.find(s => s.id === bent.world), b = bent.beta;
      if (bent.station) {
        // The station held in the middle, where the ship sees it.
        const X = unit(b), Y = unit(cross(X, [0, 0, 1])), Z = cross(Y, X), e = bent.station.eye, to = [0, 1, 2].map(i => -(e[0] * X[i]! + e[1] * Y[i]! + e[2] * Z[i]!)); return { ...own, bent, look: look(OUT, toShip(unit(to), b).dir, [0, 0, 1], high(76, .5625)) };
      }
      if (!w) return { ...own, bent, look: look(OUT, b, [0, 0, 1], 60) };
      // Flight makes what lies ahead smaller: so near that its half width among the stars, seen from the ship, is that of the old picture. A third of the lit side is night.
      const speed = Math.hypot(...b), shrink = Math.sqrt((1 + speed) / (1 - speed)), wide = 2 * Math.atan(shrink * Math.tan(.42 * 30 * deg / 2)), sun = own.spheres.find(s => s.albedo === undefined)!, to = unit(sun.position.map((x, i) => x - w.position[i]!)), side = unit(cross(to, [0, 0, 1])), from = unit(to.map((x, i) => x * Math.cos(1.1) + side[i]! * Math.sin(1.1))), fwd = from.map(x => -x) as V3, far = w.radiusM / Math.sin(Math.min(wide, 1.4));
      return { ...own, bent: { ...bent, beta: fwd.map(x => x * speed) as V3 }, look: look(w.position.map((x, i) => x + from[i]! * far) as V3, fwd, [0, 0, 1], 30) };
    }
    case 'warp': return { ...own, bent, look: look(OUT, cross(bent.way, [0, 0, 1]), [0, 0, 1], 60) };
  }
}
const finite = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi, vec = (x: unknown, most: number): x is V3 => Array.isArray(x) && x.length === 3 && x.every(v => finite(v, -most, most)) && Math.hypot(...x as number[]) <= most;
const word = (x: unknown): x is string => typeof x === 'string' && x.length < 40, moment = (x: unknown) => x === undefined || typeof x === 'string' && /^-?\d{1,60}$/.test(x);
/** A link's words about it, or null when they are not sound. */
export function readBent(x: unknown): Bent | null {
  const b = x as Bent | null; if (!b || typeof b !== 'object') return null;
  switch (b.kind) {
    case 'path': return Array.isArray(b.holes) && b.holes.length > 0 && b.holes.length <= 4 && b.holes.every(h => h && word(h.ball) && finite(h.suns, 1e-3, 1e11) && (h.spin === undefined || vec(h.spin, .998))) && Array.isArray(b.balls) && b.balls.length < 4 && b.balls.every(word) && (b.group === undefined || finite(b.group, 50, 5000)) && (b.apart === undefined || finite(b.apart, 4, 1000)) && moment(b.at) ? b : null;
    case 'cluster': return b.id in CLUSTERS && finite(b.mass, 0, 1000) ? b : null;
    case 'flight': return vec(b.beta, .999999) && (b.world === undefined || word(b.world)) && (b.station === undefined || !!b.station && vec(b.station.eye, 1e4) && vec(b.station.sun, 10)) ? b : null;
    case 'warp': return vec(b.way, 1.001) && Math.hypot(...b.way) > .5 && finite(b.speed, 0, 100) ? b : null;
    case 'fall': return finite(b.suns, 1e-3, 1e11) && finite(b.spin, 0, .998) && finite(b.r, .02, 60) && finite(b.above, 1, 179) && moment(b.at) ? b : null;
    case 'space': return [...SPACES, ...STUDIES].some(s => s.id === b.id) && finite(b.r, .1, 1000) && finite(b.above, 1, 179) && (b.beside === undefined || !!b.beside && finite(b.beside.spin, 0, .998) && ['rest', 'carried', 'turning', 'fall'].includes(b.beside.stand)) ? b : null;
    default: return null;
  }
}
