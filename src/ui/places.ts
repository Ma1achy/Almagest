/** Ready scenes at one body of a star system: what the system is made from, and from where one looks. The same list serves the app and the picture tools. */
import { DISCS, type DiscState } from '../universe/systems/hole';
import { YOUNG_DISCS } from '../universe/systems/young';
import { seededBirth, seedOfSheet } from '../photometric/body/birth/seeded';
import type { SavedSystem } from '../session/star-system';
import { MILKY_WAY_KPC_PER_UNIT as K, SUN_POSITION } from '../photometric/milky-way';
import type { V3 } from './travel';
import { LENS_PLACES } from '../photometric/lens/places';

export interface Place { id: string; name: string; kind: string; system: SavedSystem;
  /** Of the main body: degrees above the plane it turns in, and how many of its radii away; a hole's radius is that of its shadow. */ above: number; radii: number;
  /** Wait for a flare on this side. */ flare?: true; /** Opened by its name only, not in the page's list. */ unlisted?: true;
  /** Said with it: that it is made up, or made stronger than in nature. */ note?: string;
  /** From where a disc round a young star is seen: au on its own axes, the opening across a picture 1.6 times as wide as high, degrees. `above` and `radii` then say nothing. */ view?: { eye: V3; look: V3; up: V3; fov: number } }
const beside: V3 = [SUN_POSITION[0] + 4e-4, SUN_POSITION[1] - 3e-4, SUN_POSITION[2] + 1e-4];
// So heavy a hole has no place beside the Sun: above the disc, with the whole galaxy behind it.
const over: V3 = [8 / K, 0, 5 / K], hole = (id: string, name: string, above: number, far: number, disc: DiscState = 'thin'): Place => ({ id, name, kind: 'Black hole', above, radii: far / Math.sqrt(27), system: { seed: 1, mass: DISCS[disc].massSun, age: 10, metals: 0, fed: DISCS[disc].eddington, ...(disc === 'thin' ? {} : { disc }), at: over } });
/** In a galaxy, beside the first of its young stars' jets: how many there are (0 is the switch: none), how far one stands, pc. */
export const JETS = { id: 'young-star-jets', name: 'Jets of a young star', kind: 'Jets', galaxy: 'spiral', count: 8, farPc: 1.6 } as const;
const RAD = Math.PI / 180;
/** The eye of the old pictures (Camera.orbit of cloud/planet-discs-3): so many degrees from the pole, round by `az`, `far` au off, `wide` au across. */
const orbit = (from: number, az: number, far: number, wide: number, roll = 0) => {
  const i = from * RAD, a = az * RAD, q = roll * RAD, d: V3 = [Math.sin(i) * Math.cos(a), Math.sin(i) * Math.sin(a), Math.cos(i)], up: V3 = [-Math.cos(i) * Math.cos(a), -Math.cos(i) * Math.sin(a), Math.sin(i)], side = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
  return { eye: d.map(x => far * x) as V3, look: [0, 0, 0] as V3, up: up.map((x, k) => x * Math.cos(q) + side[k]! * Math.sin(q)) as V3, fov: 2 * Math.atan(wide / 2 / far) / RAD };
};
/** An eye close by, and what it looks at: radius, azimuth, height, au (planet-discs-2 final.py and -3 views.py, `e`). */
const close = (from: V3, to: V3, fov: number) => { const e = ([r, a, z]: V3): V3 => [r * Math.cos(a), r * Math.sin(a), z]; return { eye: e(from), look: e(to), up: [0, 0, 1] as V3, fov }; };
/** Radius and azimuth of the planet in the gap of `giants`, and azimuth of that of `gap-2`, as their flows have them. */
const PLANET = [46.08, 4.732311724571723], PLANET_2 = 6.054105536274797;
/** That of cloud/discs-systems (sheets.py, view): `fov` across. */
const aside = (from: number, far: number, fov: number, az = 0, up: V3 = [0, 0, 1]) => { const a = from * RAD, z = az * RAD; return { eye: [far * Math.sin(a) * Math.sin(z), -far * Math.sin(a) * Math.cos(z), far * Math.cos(a)] as V3, look: [0, 0, 0] as V3, up, fov }; };
const disc = (id: string, view: NonNullable<Place['view']>, name = YOUNG_DISCS[id]![0], as = id): Place => ({ id: `disc-${as}`, name, kind: /^(needle|off|clumps|age-\d\d|zodiacal)/.test(id) ? 'Debris' : 'Young star', above: 0, radii: 0, view, system: { seed: 1, mass: YOUNG_DISCS[id]![3], age: .001, metals: 0, birth: id, at: beside } });
/** The cradle's camera leans by .35 (sheets.py, cradle). */
const CRADLE: V3 = (() => { const a = 68 * RAD, z = 10 * RAD, f = [-Math.sin(a) * Math.sin(z), Math.sin(a) * Math.cos(z), -Math.cos(a)], l = Math.hypot(f[0]!, f[1]!), r = [f[1]! / l, -f[0]! / l, 0], u = [r[1]! * f[2]!, -r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!]; return [0, 1, 2].map(i => u[i]! * Math.cos(.35) - r[i]! * Math.sin(.35)) as V3; })();
/** Discs in which planets form and belts of debris, each from where its kept picture was drawn (docs/ports/port-planet-discs.md). */
export const DISC_PLACES: readonly Place[] = [
  disc('heavy', orbit(22, 20, 20000, 420)), disc('young', orbit(68, 30, 40000, 5000)), disc('boiled', { eye: [-600, -9000, 2300], look: [-420, 0, -60], up: [0, 0, 1], fov: 15.5 }), disc('giants', orbit(24, 20, 20000, 420)), disc('main', orbit(87.5, 20, 20000, 480), 'Disc edge-on with its jet', 'edge-on'),
  disc('main', orbit(35, 20, 20000, 420)), disc('vortex', orbit(20, 20, 20000, 440)), disc('snow', orbit(12, 20, 20000, 330)), disc('companion', orbit(28, 20, 20000, 440)), disc('infall', orbit(32, 20, 20000, 620)), disc('broken', orbit(18, 20, 20000, 460)),
  disc('broken-2', orbit(18, 0, 20000, 520)), disc('main-2', orbit(8, 20, 20000, 480)), disc('main-2', orbit(50, 20, 20000, 480), 'Disc in millimetres', 'millimetres'),
  // Close by, with a finer piece of the grid about the eye (birth/wedge.ts).
  ...(([r, a]) => [disc('giants', close([r! + 2.6, a! + .125, 3.3], [r! - 4, a! - .055, -.9], 62), 'Young planet with its own small disc', 'gap-planet'), disc('giants', close([r! - 20, a! + .35, 9], [r! + 4, a! - .05, 0], 48), 'Lit wall of a gap in a disc', 'gap-wall'), disc('giants', close([r! * 1.75, a! - .62, .95 * r!], [r! * .72, a! + .10, 0], 50), 'Over the wall into the gap of a disc', 'gap-over')])(PLANET),
  disc('main', close([120, 5.1, 32], [36, 5.72, 0], 48), 'Low over the surface of a disc', 'surface'), disc('main', close([128, 5, 40], [14, 5.3, -2], 46), 'Low over a disc, towards its star', 'surface-star'),
  // The second pass's own, and ten from seeds.
  disc('heavy-2', orbit(25, 0, 20000, 460)), disc('heavy-2', orbit(62, 60, 20000, 460), 'Heavy disc, soft, aslant', 'heavy-2-aslant'), disc('broken-2', orbit(52, 100, 20000, 520), 'Broken disc, soft, aslant', 'broken-2-aslant'),
  disc('young-2', orbit(66, 30, 26000, 5200)), disc('young-2', orbit(72, 200, 20000, 1300), 'Star being born, soft, nearer', 'young-2-nearer'), disc('young-2', orbit(84, 300, 20000, 2600), 'Star being born, soft, from its side', 'young-2-side'),
  ...([[60000, 14, 'far off', 'far'], [9000, 34, 'coming near', 'middle'], [900, 48, 'near', 'near']] as const).map(([d, fov, how, id]) => disc('young-2', close([d * Math.sin(70 * RAD), .5, d * Math.cos(70 * RAD)], [0, 0, 0], fov), `Star being born, soft, ${how}`, `young-2-${id}`)),
  ...(a => [disc('gap-2', close([68, a + .17, 10], [38, a - .03, 4], 64)), disc('gap-2', close([26, a - .9, 15], [60, a + .12, 2], 66), 'Inside a gap, looking outward', 'gap-2-outward')])(PLANET_2), disc('surface-2', { eye: [84, -20, 27], look: [0, 3, -1], up: [0, 0, 1], fov: 66 }),
  ...Array.from({ length: 10 }, (_, i) => { const n = i + 1, s = seededBirth(seedOfSheet(n)), wide = (s.fallen ? 9 : 4.6) * s.birth.params.rd!; return disc(`seed-${n}`, orbit(s.from, 40 * n, 40 * wide, wide, 77 * n % 50 - 25)); }),
  // The needle lies half a radian aslant in its picture.
  disc('needle', aside(89.2, 6000, 10, 0, [-Math.sin(.5), 0, Math.cos(.5)])), disc('off-centre', aside(65, 6000, 5.2, 30)), disc('clumps', aside(35, 5000, 4.6)), disc('zodiacal', { eye: [0, -1, .004], look: [Math.sin(38 * RAD), Math.cos(38 * RAD) - 1, .304], up: [0, 0, 1], fov: 62 }),
  disc('age-0.1', aside(55, 9000, 38, 20)), disc('age-1', aside(55, 2000, 17, 20)), disc('class-0', aside(68, 14000, 34, 10, CRADLE)), disc('class-1', aside(68, 14000, 34, 10, CRADLE)), disc('outburst', aside(68, 14000, 34, 10, CRADLE)),
  ...['age-10', 'age-100', 'age-5000'].map(a => disc(a, aside(55, 839.038, 8.5, 20))),
];
export const PLACES: readonly Place[] = [
  { id: 'sun-like-star', name: 'Sun-like star', kind: 'Star', above: 10, radii: 3.2, system: { seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1, at: beside } },
  { id: 'red-dwarf-flare', name: 'Red dwarf with a flare', kind: 'Star', above: 10, radii: 3.2, flare: true, system: { seed: 15, mass: .2, age: .02, metals: 0, stars: 1, at: beside } },
  // Giants are made from their light over the Sun's; the mass follows from the age. As the study's red giant (3900 K, cells .056 of its radius) and its supergiant (3600 K); from 7.5 radii one stands outside the supergiant's veil.
  { id: 'red-giant', name: 'Red giant', kind: 'Star', above: 7, radii: 3.2, system: { seed: 5, mass: 1, light: 1500, age: 1, metals: 0, stars: 1, at: beside } },
  { id: 'red-supergiant', name: 'Red supergiant', kind: 'Star', above: 8, radii: 7.5, system: { seed: 21, mass: 1, light: 5e4, age: .02, metals: 0, stars: 1, at: beside } },
  hole('black-hole-low', 'Black hole, 5° above its disc', 5, 60), hole('black-hole', 'Black hole, 30° above its disc', 30, 75), hole('black-hole-high', 'Black hole, 80° above its disc', 80, 75),
  hole('black-hole-opaque', 'Black hole with an opaque disc', 5, 60, 'opaque'), 
  // From 5 degrees its middle and lower bands are up to 23 % too bright beside the study; unlisted until the cause is found.
  { ...hole('black-hole-thick', 'Black hole with a thick disc', 5, 110, 'thick'), unlisted: true },
  // Bent light and fast flight: first seen from where the scene itself says (lens/places.ts).
  ...LENS_PLACES.map((p): Place => ({ id: p.id, name: p.name, kind: p.kind, note: p.note, above: 0, radii: 3.2, system: { seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1, ...p.system, at: p.at === 'sun' ? beside : p.at.map(x => x / K) as V3, bent: p.bent } })),
  ...DISC_PLACES,
];
