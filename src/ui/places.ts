/** Ready scenes at one body of a star system, or on the ground of a world: what the system is made from, and from where one looks. The same list serves the app and the picture tools. */
import { DISCS, type DiscState } from '../universe/systems/hole';
import { YOUNG_DISCS } from '../universe/systems/young';
import type { SavedSystem } from '../session/star-system';
import { MILKY_WAY_KPC_PER_UNIT as K, SUN_POSITION } from '../photometric/milky-way';
import { steps, written } from '../universe/clock';
import type { V3 } from './travel';
import { LENS_PLACES } from '../photometric/lens/places';

export interface Place { id: string; name: string; kind: string; system: SavedSystem;
  /** Of the main body: degrees above the plane it turns in, and how many of its radii away; a hole's radius is that of its shadow. */ above: number; radii: number;
  /** Not at the main body but down on a world: a bookmark. Degrees on its ground, m over it, and the moment (universe/clock.ts `written`). All that is seen there follows from the system's seed. */ ground?: { world: string; lat: number; lon: number; heightM: number; moment: string };
  /** Wait for a flare on this side. */ flare?: true; /** Opened by its name only, not in the page's list. */ unlisted?: true;
  /** Said with it: that it is made up, or made stronger than in nature. */ note?: string;
  /** From where a disc round a young star is seen: au on its own axes, the opening across a picture 1.6 times as wide as high, degrees. `above` and `radii` then say nothing. */ view?: { eye: V3; look: V3; up: V3; fov: number } }
const beside: V3 = [SUN_POSITION[0] + 4e-4, SUN_POSITION[1] - 3e-4, SUN_POSITION[2] + 1e-4];
// So heavy a hole has no place beside the Sun: above the disc, with the whole galaxy behind it.
const over: V3 = [8 / K, 0, 5 / K], hole = (id: string, name: string, above: number, far: number, disc: DiscState = 'thin'): Place => ({ id, name, kind: 'Black hole', above, radii: far / Math.sqrt(27), system: { seed: 1, mass: DISCS[disc].massSun, age: 10, metals: 0, fed: DISCS[disc].eddington, ...(disc === 'thin' ? {} : { disc }), at: over } });
/** In a galaxy, beside the first of its young stars' jets: how many there are (0 is the switch: none), how far one stands, pc. */
export const JETS = { id: 'young-star-jets', name: 'Jets of a young star', kind: 'Jets', galaxy: 'spiral', count: 8, farPc: 1.6 } as const;
/** On the ground of worlds that nobody drew: a seed, a spot and an hour, and nothing else. What stands there follows (src/flora/sites/grown.ts). Not in the page's list before their pictures were judged. */
const down = (id: string, name: string, seed: number, world: string, lat: number, lon: number, seconds: number, heightM = 1.7): Place => ({ id, name, kind: 'Ground', above: 0, radii: 3, unlisted: true, system: { seed, mass: 1, age: 4.6, metals: 0, at: beside }, ground: { world, lat, lon, heightM, moment: written(steps(seconds)) } });
export const LANDINGS: readonly Place[] = [
  down('land-dry', 'Dry land', 594, 'E2', 25.83302, -56.57909, 3794), down('land-temperate', 'Mild wood', 594, 'E2', 39.86327, -72.94792, 7511), down('land-cold', 'Cold land', 498, 'A1', 71.79894, -109.89919, 54409),
  down('land-wet', 'Wet forest', 498, 'A1', -12.40747, -175.76727, 59007), down('land-coast', 'Coast', 594, 'E2', -72.31144, 142.14327, 4723), down('land-mountain', 'High mountain', 498, 'A1', 32.43967, 38.98233, 88894),
];
const RAD = Math.PI / 180;
/** The eye of the old pictures (Camera.orbit of cloud/planet-discs-3): so many degrees from the pole, round by `az`, `far` au off, `wide` au across. */
const orbit = (from: number, az: number, far: number, wide: number) => { const i = from * RAD, a = az * RAD; return { eye: [far * Math.sin(i) * Math.cos(a), far * Math.sin(i) * Math.sin(a), far * Math.cos(i)] as V3, look: [0, 0, 0] as V3, up: [-Math.cos(i) * Math.cos(a), -Math.cos(i) * Math.sin(a), Math.sin(i)] as V3, fov: 2 * Math.atan(wide / 2 / far) / RAD }; };
/** That of cloud/discs-systems (sheets.py, view): `fov` across. */
const aside = (from: number, far: number, fov: number, az = 0, up: V3 = [0, 0, 1]) => { const a = from * RAD, z = az * RAD; return { eye: [far * Math.sin(a) * Math.sin(z), -far * Math.sin(a) * Math.cos(z), far * Math.cos(a)] as V3, look: [0, 0, 0] as V3, up, fov }; };
const disc = (id: string, view: NonNullable<Place['view']>, name = YOUNG_DISCS[id]![0], as = id): Place => ({ id: `disc-${as}`, name, kind: /^(needle|off|clumps|age|zodiacal)/.test(id) ? 'Debris' : 'Young star', above: 0, radii: 0, view, system: { seed: 1, mass: YOUNG_DISCS[id]![3], age: .001, metals: 0, birth: id, at: beside } });
/** Discs in which planets form and belts of debris, each from where its kept picture was drawn (docs/ports/port-planet-discs.md). */
export const DISC_PLACES: readonly Place[] = [
  disc('heavy', orbit(22, 20, 20000, 420)), disc('young', orbit(68, 30, 40000, 5000)), disc('boiled', { eye: [-600, -9000, 2300], look: [-420, 0, -60], up: [0, 0, 1], fov: 15.5 }), disc('giants', orbit(24, 20, 20000, 420)), disc('main', orbit(87.5, 20, 20000, 480), 'Disc edge-on with its jet', 'edge-on'),
  disc('main', orbit(35, 20, 20000, 420)), disc('vortex', orbit(20, 20, 20000, 440)), disc('snow', orbit(12, 20, 20000, 330)), disc('companion', orbit(28, 20, 20000, 440)), disc('infall', orbit(32, 20, 20000, 620)), disc('broken', orbit(18, 20, 20000, 460)),
  disc('broken-2', orbit(18, 0, 20000, 520)), disc('main-2', orbit(8, 20, 20000, 480)), disc('main-2', orbit(50, 20, 20000, 480), 'Disc in millimetres', 'millimetres'),
  // The needle lies half a radian aslant in its picture.
  disc('needle', aside(89.2, 6000, 10, 0, [-Math.sin(.5), 0, Math.cos(.5)])), disc('off-centre', aside(65, 6000, 5.2, 30)), disc('clumps', aside(35, 5000, 4.6)), disc('zodiacal', { eye: [0, -1, .004], look: [Math.sin(38 * RAD), Math.cos(38 * RAD) - 1, .304], up: [0, 0, 1], fov: 62 }),
  ...['age-10', 'age-100', 'age-5000'].map(a => disc(a, aside(55, 839.038, 8.5, 20))),
];
export const PLACES: readonly Place[] = [
  ...LANDINGS,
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
