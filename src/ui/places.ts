/** Ready scenes at one body of a star system, or on the ground of a world: what the system is made from, and from where one looks. The same list serves the app and the picture tools. */
import { DISCS, type DiscState } from '../universe/systems/hole';
import { YOUNG_DISCS } from '../universe/systems/young';
import { seededBirth, seedOfSheet } from '../photometric/body/birth/seeded';
import type { SavedSystem } from '../session/star-system';
import { COMPACTS, type CompactName } from '../universe/systems/compact';
import { PAIRS, type PairName } from '../universe/systems/feeding';
import { GASSY, type GassyName } from '../universe/systems/gassy';
import { SUNS, type SunName } from '../universe/systems/suns';
import { MILKY_WAY_KPC_PER_UNIT as K, SUN_POSITION } from '../photometric/milky-way';
import { steps, written } from '../universe/clock';
import type { V3 } from './travel';
import { LENS_PLACES } from '../photometric/lens/places';

/** From where a region of a star is seen, in radii: `far` off; over its horizon, or above it where `tilt` is given; across, `wide` times how far its poles lie apart, or as the place says; `behind`: degrees behind the region where a prominence stands (scenes.py, `limb_ha`). */
export interface RegionView { pair: number; far: number; wide?: number; side?: number; aim?: number; up?: number; tilt?: number; turn?: number; behind?: number }
/** Eye, what it looks at and up, radii, for a pair of poles (scenes.py, `limb_view`, `over_view`). */
export function regionView(r: RegionView, plus: V3, minus: V3): { eye: V3; look: V3; up: V3; fov: number | null } {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mix = (...p: [number, V3][]): V3 => [0, 1, 2].map(i => p.reduce((s, [k, v]) => s + k * v[i]!, 0)) as V3, m = unit(mix([1, plus], [1, minus])), a0 = mix([1, plus], [-1, minus]), ax = unit(mix([1, a0], [-dot(a0, m), m])), b = cross(m, ax), apart = Math.hypot(...a0), fov = r.wide === undefined ? null : 2 * Math.atan(r.wide * apart / r.far) * 180 / Math.PI;
  if (r.behind !== undefined) { const e = unit(cross([0, 0, 1], m)), n = cross(m, e), D = Math.PI / 180, t = unit(mix([Math.cos(r.behind * D), m], [-Math.sin(r.behind * D), n], [1.5 * D, e])), back = unit(mix([1, n], [-dot(t, n), t])); return { eye: mix([1 + (r.up ?? 0), t], [r.far, back]), look: mix([1 + (r.aim ?? 0), t]), up: t, fov }; }
  if (r.tilt === undefined) { const s = r.side ?? 0; return { eye: mix([1 + (r.up ?? 0), m], [r.far * Math.cos(s), b], [r.far * Math.sin(s), ax]), look: mix([1 + (r.aim ?? 0) * (r.wide === undefined ? 1 : apart), m]), up: m, fov }; }
  const c = mix([Math.cos(r.turn ?? 0), ax], [Math.sin(r.turn ?? 0), b]), s = cross(m, c); return { eye: mix([1 + r.far * Math.cos(r.tilt), m], [-r.far * Math.sin(r.tilt), s]), look: m, up: mix([1, s], [1e-3, m]), fov };
}
export interface Place { id: string; name: string; kind: string; system: SavedSystem;
  /** Of the main body: degrees above the plane it turns in, and how many of its radii away; a hole's radius is that of its shadow. */ above: number; radii: number;
  /** Not at the main body but down on a world: a bookmark. Degrees on its ground, m over it, and the moment (universe/clock.ts `written`). All that is seen there follows from the system's seed. */ ground?: { world: string; lat: number; lon: number; heightM: number; moment: string };
  /** Wait for a flare on this side. */ flare?: true; /** Opened by its name only, not in the page's list. */ unlisted?: true;
  /** Said with it: that it is made up, or made stronger than in nature. */ note?: string;
  /** From where a disc round a young star is seen: au on its own axes, the opening across a picture 1.6 times as wide as high, degrees. `above` and `radii` then say nothing. */ view?: { eye: V3; look: V3; up: V3; fov: number; /** Lengths are radii of the star, on axes that do not turn with it. */ radii?: true; /** Beside a pair of spots, counted from the widest, on the star's own axes. */ region?: RegionView; /** Lengths are the distance of a feeding pair, from the eater, on the pair's axes at that moment: toward the giver, the way it goes, the pole. */ pair?: true; /** The same axes, lengths in radii of the eater. */ eater?: true };
  /** Three bands it is seen in, um, the heat of a black body that they show as white, K, the colour that white is printed in, and the width of each, e-folds. */ bands?: { um: V3; white: number; tint?: V3; width?: number } }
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
/** The same on worlds whose life is imagined (src/alien/wild): their system brings that life with it, whatever the universe's own setting is. */
const wild = (id: string, name: string, seed: number, mass: number, world: string, lat: number, lon: number, seconds: number): Place => { const p = down(id, name, seed, world, lat, lon, seconds); return { ...p, note: 'Its life is imagined', system: { ...p.system, mass, imagined: 1 } }; };
export const WILD_LANDINGS: readonly Place[] = [
  wild('land-wild-fungi', 'Wood of fungi', 142, 1.03, 'A4', 47.5896, -96.9617, 16663), wild('land-wild-roofs', 'Desert of shade plants', 1013, 1.2, 'A2', -25.9126, 49.2032, 6997), wild('land-wild-lamps', 'Lamp trees', 552, 0.81, 'A6', -0.5157, -30.7729, 71192),
];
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
/** A neutron star as the study saw it (cloud/compact-look-4, star3.py): from where, in radii, colatitude and longitude in degrees; the opening across a picture 16 : 9; its three bands, um, and the heat that they show as white, K; 0: by eye. */
const AWAY = (v: V3, r: number, off: V3 = [0, 0, 0]): V3 => { const l = Math.hypot(...v); return v.map((x, i) => x / l * r + off[i]!) as V3; };
const POLAR = (r: number, colat: number, lon: number): V3 => { const a = colat * Math.PI / 180, b = lon * Math.PI / 180; return [r * Math.sin(a) * Math.cos(b), r * Math.sin(a) * Math.sin(b), r * Math.cos(a)]; };
/** Middle of a band given by its ends in keV, um: the geometric mean. */
const kev = (...ends: [number, number][]) => ends.map(([a, b]) => 1.239842e-3 / Math.sqrt(a * b)) as V3;
export const COL = { um: kev([.5, 3], [3, 8], [8, 30]), white: 2.2 * 1.16045e7 }, COOL = { um: kev([.03, .12], [.12, .5], [.5, 2]), white: .085 * 1.16045e7 }, SOFT = { um: kev([.2, .5], [.5, 1], [1, 2.5]), white: .098 * 1.16045e7 }, MID = { um: kev([.5, 2], [2, 5], [5, 12]), white: 1.7 * 1.16045e7 }, HARD = { um: kev([2, 10], [10, 30], [30, 100]), white: 9.5 * 1.16045e7 };
const compact = (id: string, as: CompactName, name: string, eye: V3, fov: number, bands?: { um: V3; white: number }, look: V3 = [0, 0, 0]): Place => ({ id, name, kind: 'Neutron star', above: 0, radii: 0, view: { eye, look, up: [0, 0, 1], fov, radii: true }, ...bands ? { bands } : {}, system: { seed: 1, mass: COMPACTS[as].mass, age: 5, metals: 0, compact: as, at: beside } });
/** Neutron stars; the first five and the flare at the study's own cameras. */
export const COMPACT_PLACES: Place[] = [
  compact('pulsar-caps', 'pulsar-j0030', 'Pulsar with hot caps, X-ray', POLAR(6.2, 54, 0), 48, COOL), compact('pulsar-eye', 'pulsar-j0030', 'Pulsar, visible', POLAR(6.2, 54, 0), 48),
  compact('pulsar-crescent', 'pulsar-j0030', 'Over a pulsar’s crescent, X-ray', /* the study's star stood .15 of a turn earlier here */ POLAR(2.3, 146, 218), 66, COOL, POLAR(.8, 2.95 * 180 / Math.PI, 2.86 * 180 / Math.PI + 54)),
  compact('neutron-star-crust', 'neutron-star-crust', 'Neutron star with a wound-up field, X-ray', POLAR(6.2, 108, 22), 40, SOFT), compact('neutron-star-crust-near', 'neutron-star-crust', 'Over a crust with a wound-up field, X-ray', POLAR(2.1, 118, 8), 62, SOFT, [.25, -.1, -.35]), compact('neutron-star-glitch', 'neutron-star-glitch', 'Neutron star after a glitch, X-ray', POLAR(4.2, 96, 40), 44, SOFT),
  compact('pulsar-wind', 'pulsar-wind', 'Wind of a pulsar, visible', AWAY([-.55, -.95, .38], 9 * 1574.6 / 12), 42), compact('pulsar-young', 'pulsar-young', 'Young pulsar, X-ray', POLAR(6.2, 78, 38), 48, SOFT), compact('neutron-star-fast', 'neutron-star-fast', 'Neutron star, 620 turns a second, X-ray', POLAR(6.2, 80, 0), 48, MID),
  compact('magnetar-flare', 'magnetar-flare', 'Magnetar after a giant flare, X-ray', POLAR(9.5, 72, 100), 62, HARD, [0, 0, .15]), compact('magnetar-flare-near', 'magnetar-flare', 'Magnetar’s plasma, close, X-ray', POLAR(4.6, 80, 118), 62, HARD, [.2, .6, .1]),
];
/** Pairs that feed, at the study's cameras (scenes3.py): from `r` distances away, degrees from the pole and round from the giver, looking at a place between them. */
const feeding = (id: string, as: PairName, name: string, r: number, inc: number, lon: number, fov: number, look: V3 = [.4, 0, 0]): Place => ({ id, name, kind: 'Feeding pair', above: 0, radii: 0, view: { eye: POLAR(r, inc, lon).map((x, i) => x + look[i]!) as V3, look, up: [0, 0, 1], fov, pair: true }, system: { seed: 1, mass: PAIRS[as].eater.mass, age: 5, metals: 0, compact: as, at: beside } });
const fed = (id: string, as: PairName, name: string, r: number, colat: number, lon: number, fov: number, bands: { um: V3; white: number }, look: V3 = [0, 0, 0]): Place => ({ ...feeding(id, as, name, 0, 0, 0, fov), kind: 'Neutron star', bands, view: { eye: POLAR(r, colat, lon), look, up: [0, 0, 1], fov, eater: true } });
/** An old nova's shell at the study's cameras (web.py), its lengths in radii of the shell. */
const thrown = (id: string, name: string, eye: V3, fov: number, look: V3 = [0, 0, 0]): Place => { const k = COMPACTS['nova-shell'], R = k.shell.years * 31557600 * k.shell.speed / k.radius; return { ...compact(id, 'nova-shell', name, eye.map(x => x * R) as V3, fov, undefined, look.map(x => x * R) as V3), kind: 'Nebula' }; };
export const SHELL_PLACES: Place[] = [thrown('nova-shell', 'Shell of a nova, a hundred years after', AWAY([-.8, -1, .3], 4.6), 49), thrown('nova-shell-near', 'Near side of a nova’s shell', AWAY([-.8, -1, .25], 1.55, [.25, -.2, 0]), 52, [.1, -.1, .15])];
export const PAIR_PLACES: Place[] = [
  fed('x-ray-pulsar', 'x-ray-pulsar', 'X-ray pulsar', 27, 66, -40, 44, MID), fed('x-ray-pulsar-column', 'x-ray-pulsar', 'Column on a pole of an X-ray pulsar', 4, 70, -48, 33, COL, [.42, -.05, .86]), fed('x-ray-burst', 'x-ray-burst', 'X-ray burst', 6.4, 76, 28, 40, MID),
  feeding('dwarf-nova', 'dwarf-nova', 'Dwarf nova in outburst', 3, 62, -62, 38), feeding('dwarf-nova-disc', 'dwarf-nova', 'Dwarf nova’s disc from above', 1.05, 58, 62, 52, [.12, .06, 0]), feeding('dwarf-nova-star', 'dwarf-nova', 'Star that feeds a dwarf nova', 1.45, 80, -78, 50, [.62, 0, 0]),
  feeding('dwarf-nova-star-near', 'dwarf-nova', 'Over the star that feeds a dwarf nova', .3, 78, -104, 50, [.72, 0, -.1]), feeding('dwarf-nova-quiet', 'dwarf-nova-quiet', 'Dwarf nova between outbursts', 3, 62, -62, 38), feeding('hole-pair', 'hole-pair', 'Black hole fed by a star', 3.2, 66, -118, 36), feeding('hole-pair-wide', 'hole-pair-wide', 'Black hole fed by a subgiant', 3, 66, -118, 38), feeding('polar', 'polar', 'Magnetic white dwarf with no disc', 2.1, 72, -70, 42, [.42, 0, 0]),
];
/** Stars of gas and dust at the study's cameras (cloud/stars-look-3, scenes.py), in radii; the opening goes across, as wide as the study's pictures were. */
const gassy = (id: GassyName, kind: string, eye: V3, fov: number, far = 1): Place => ({ id, name: GASSY[id].name, kind, above: 0, radii: 0, view: { eye: eye.map(x => x * far) as V3, look: [0, 0, 0], up: [0, 0, 1], fov, radii: true }, system: { seed: 1, mass: GASSY[id].mass, age: id === 'white-dwarf-rubble' || id === 'brown-dwarf' ? 1 : .004, metals: 0, compact: id, at: beside } });
/** The Sun and its like at the study's cameras (scenes.py), in radii. */
const sunny = (id: string, as: SunName, name: string, eye: V3, fov: number, bands?: Place['bands'], region?: RegionView): Place => ({ id, name, kind: 'Star', above: 0, radii: 0, view: { eye, look: [0, 0, 0], up: [0, 0, 1], fov, radii: true, ...region ? { region } : {} }, ...bands ? { bands } : {}, system: { seed: 3, mass: SUNS[as].mass, age: 4.57, metals: 0, compact: as, at: beside } });
const FROM = (r: number): V3 => { const v = [1, .2, .12], l = Math.hypot(...v); return v.map(x => r * x / l) as V3; }, EUV = { um: [.0171, .0171, .0171] as V3, white: 1e6, tint: [1, .62, .16] as V3 }, FIVE = { um: [.0211, .0193, .0171] as V3, white: 1.6e6 }, RED = { um: [.65628, .65628, .65628] as V3, white: 5772, tint: [1, .2, .03] as V3, width: 1.5e-4 }, NONE: V3 = [0, 0, 7];
/** A disc round a hole at the study's cameras (cloud/disc-volume-3, jobs/others.json), in GM/c^2: degrees from the pole, the way round, what it looks at, the opening across. */
const round = (id: string, name: string, disc: DiscState, far: number, inc: number, az: number, fov: number, look: V3 = [0, 0, 0], bands?: { um: V3; white: number }): Place => ({ id, name, kind: 'Black hole', above: 0, radii: 0, view: { eye: POLAR(far, inc, az).map(x => x / Math.sqrt(27)) as V3, look: look.map(x => x / Math.sqrt(27)) as V3, up: [0, 0, 1], fov, radii: true }, ...bands ? { bands } : {},
  system: { seed: 1, mass: DISCS[disc].massSun, age: 10, metals: 0, fed: DISCS[disc].eddington, disc, at: beside } });
export const FALLEN_PLACES: Place[] = [
  round('torn-star', 'Torn star falling into a black hole', 'torn', 900, 62, -60, 50, [150, 0, 0]), round('torn-star-near', 'Disc made of a torn star', 'torn', 210, 50, -60, 50),
  round('hot-disc', 'Hot disc of a small black hole, X-ray', 'hot', 90, 68, 0, 50, [0, 0, 0], { um: kev([1.8, 2.2], [2.2, 2.6], [2.6, 3.1]), white: 5.8e6 }),
];
export const SUN_PLACES: Place[] = [
  sunny('sun-eclipse', 'sun-eclipse', 'Total eclipse of the Sun', FROM(16), 26), sunny('sun-ejection', 'sun-ejection', 'Sun throwing out gas', FROM(30), 28), sunny('sun-ultraviolet', 'sun', 'Sun at 17.1 nm', FROM(7), 22, EUV), sunny('sun-colours', 'sun', 'Sun at 21.1, 19.3 and 17.1 nm', FROM(7), 22, FIVE),
  sunny('sun-loops', 'sun', 'Magnetic loops on the Sun, 17.1 nm', NONE, 40, EUV, { pair: 0, far: 1.2, wide: 1.6, side: .5, aim: .4 }), sunny('sun-loops-colours', 'sun', 'Magnetic loops on the Sun, three bands', NONE, 40, FIVE, { pair: 0, far: 1.2, wide: 1.6, side: .5, aim: .4 }),
  sunny('sun-flare-loops', 'sun-flare', 'Loops an hour after a flare, 17.1 nm', NONE, 40, EUV, { pair: 0, far: 1.2, wide: 1.5, tilt: 1, turn: .5 }),
  sunny('sun-prominence', 'sun-quiet-region', 'Prominence on the Sun’s edge, hydrogen', NONE, 17, RED, { pair: 3, far: .8, up: .17, aim: .026, behind: 6.5 }), sunny('sun-grass', 'sun', 'Jets of the Sun’s skin, hydrogen', NONE, 9, RED, { pair: 1, far: .45, up: .004, aim: .0035 }),
  sunny('supergiant-deep', 'supergiant-deep', 'Red supergiant with its deep edge', [0, -9, 1.2], 24), sunny('pulsating-star', 'pulsating-star', 'Pulsating star', [0, -7, 1], 30), sunny('red-dwarf', 'red-dwarf', 'Fast red dwarf', FROM(6.2), 28),
  sunny('red-dwarf-x-ray', 'red-dwarf', 'Fast red dwarf, X-ray', FROM(6), 34, { um: [.0211, .0193, .0094], white: 4e6 }),
];
export const GASSY_PLACES: Place[] = [
  gassy('o-star', 'Star', [-4, -17, 13], 32), gassy('wolf-rayet', 'Star', [-3, -46, 6], 36), gassy('fast-star', 'Star', [-1.6, -9, 3.1], 38), gassy('be-star', 'Star', [-2, -20, 5.5], 34), gassy('carbon-star', 'Star', [-20, -230, 40], 36), gassy('brown-dwarf', 'Star', [0, -7, 1.9], 22), gassy('white-dwarf-rubble', 'Star', [-14, -118, 21], 42),
  gassy('wolf-rayet-nebula', 'Star', [-.5, -5.4, .9], 30, .5 * 3.0856775814913673e16 / (2 * 6.957e8)),
];
export const PLACES: readonly Place[] = [
  ...LANDINGS, ...WILD_LANDINGS,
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
  ...COMPACT_PLACES, ...SHELL_PLACES, ...PAIR_PLACES, ...GASSY_PLACES, ...SUN_PLACES, ...FALLEN_PLACES,
];
