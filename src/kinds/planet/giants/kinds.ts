/** Winds, storms, bands and columns of the giants that are known, and of some that nobody has seen close (presets_flow.py, giants.py, columns.py and beyond.py of cloud/planet-giants). Winds are measured shapes (PRIOR; Uranus and Neptune published fits). */
import { Dice } from './dice';
import { flowOf, type Flow, type Vortex } from './flow';

type Pair = readonly [number, number];
export type KindName = 'jupiter' | 'saturn' | 'neptune' | 'uranus' | 'hot' | 'veiled' | 'puffy' | 'helium' | 'spinner' | 'dwarf' | 'losing';
/** East wind by latitude, m/s. */
const JUP: Pair[] = [[-90, 0], [-79, 0], [-72, 12], [-67.5, 28], [-64, 0], [-60.5, 33], [-57, 2], [-52.5, 38], [-49, -3], [-43.5, 42], [-39.5, -10], [-36, 32], [-32, -20], [-27, 45], [-23.5, 0], [-19.5, -60], [-15, -15], [-11, 45], [-7, 140], [-3, 95], [0, 85], [3, 90], [7, 108], [10, 60], [14, -8], [17.5, -26], [20.5, 5], [23.7, 158], [27, 10], [31, -30], [35.5, 28], [39, -14], [43, 18], [47.5, 30], [52, -4], [56.5, 24], [60, 0], [65.5, 20], [71, 0], [78, 6], [90, 0]];
const SAT: Pair[] = [[-90, 0], [-88, 120], [-84, 5], [-74, 85], [-66, 5], [-60, 105], [-53, 10], [-47, 120], [-40, 20], [-33, 200], [-22, 330], [-10, 370], [-4, 365], [0, 420], [4, 365], [10, 370], [22, 330], [33, 180], [40, 15], [47, 130], [54, 5], [61, 110], [68, 5], [76, 105], [82, 10], [87.5, 130], [90, 0]];
const lats = Array.from({ length: 181 }, (_, i) => i - 90), NEP: Pair[] = lats.map(l => [l, (-389 + .188 * l ** 2 - 1.2e-5 * l ** 4) * (Math.abs(l) > 75 ? Math.min(1, Math.max(0, (90 - Math.abs(l)) / 15)) : 1)]), URA: Pair[] = lats.map(l => { const c = (90 - l) * Math.PI / 180; return [l, 170 * (.6 * Math.sin(c) + Math.sin(3 * c))]; });

/** Even steps from one latitude on, as numpy's arange has them. */
const steps = (from: number, to: number, by: number) => Array.from({ length: Math.ceil((to - from) / by) }, (_, i) => from + i * by), cosine = (l: number) => Math.cos(l * Math.PI / 180);
const DWARF: Pair[] = [[-90, 0], ...steps(-77, 78, 11).map((l, i): Pair => [l, (i % 2 ? 1 : -1) * 90 * cosine(l) ** .5 + (Math.abs(l) < 6 ? 260 : 0)]), [90, 0]], SPUN: Pair[] = [[-90, 0], ...steps(-80, 81, 6.4).map((l, i): Pair => [l, (i % 2 ? 1 : -1) * 45 + (Math.abs(l) < 4 ? 220 : 25)]), [90, 0]];
export const FLOWS: Record<KindName, (ny?: number, seed?: number, more?: Partial<Flow>) => Flow> = {
  jupiter(ny = 1024, seed = 5, more = {}) {
    // The great spot, and one oval that has begun to redden; white ovals in a row; brown barges that turn the other way; cyclones round both poles.
    const g = new Dice(seed), V: Vortex[] = [[-60, -22.4, 5.4e6, 1.55, 118, 0], [25, -33.5, 2.9e6, 1.35, 85, 0]], wrap = (x: number) => (x % 360 + 360) % 360, of = (n: number, f: (i: number) => Vortex) => { for (let i = 0; i < n; i++) V.push(f(i)); };
    for (let i = 0; i < 9; i++) if (i !== 5) V.push([wrap(i * 360 / 9 + g.normal() * 9), -40.8, g.between(1.2, 1.7) * 1e6, 1.25, 55, .05]);
    of(5, i => [wrap(i * 72 + g.between(0, 55)), 15.6, g.between(.9, 1.3) * 1e6, 2.4, -38, 0]);
    of(3, i => [wrap(i * 90 + g.between(0, 70)), 19.2, g.between(1.4, 2) * 1e6, 1.4, 48, 0]); of(6, i => [wrap(i * 60 + g.between(0, 45)), 41.2, g.between(1, 1.7) * 1e6, 1.3, 42, 0]);
    V.push([10, 89.4, 1.5e6, 1, -85, .20]); of(8, i => [i * 45 + g.normal() * 2, 83.4 + .7 * (i % 2 ? -1 : 1), 1.45e6, 1, -80, .20]);
    V.push([200, -88.8, 2.0e6, 1, -85, .20]); of(5, i => [i * 72 + 15 + g.normal() * 2, -83.6, 1.95e6, 1, -80, .20]);
    const at: Pair[] = [[-90, .15], [-80, .3], [-72, 1.4], [-50, 1.5], [-42, .8], [-30, .4], [-24, .2], [-19, 1.6], [-14, 1.3], [-9, .3], [0, .1], [8, .5], [12, 1.4], [17, 1.2], [21, .3], [26, .5], [32, .9], [40, 1], [50, 1.5], [72, 1.5], [80, .3], [90, .15]];
    return flowOf('jupiter', 7.0e7, 1.7585e-4, JUP, { vortices: V, stormLat: at, storms: 150, stormQ: .35, wakes: [[-92, 24, -16.5, 2.4, 14]], seed, ny, ...more });
  },
  saturn(ny = 1024, seed = 5, more = {}) {
    const g = new Dice(seed), V: Vortex[] = [-42, -41, -55, 41, 42, 55, 55, 69, -68].map(la => [g.between(0, 360), la, g.between(.5, 1.3) * 1e6, 1.3, 35, 0]);
    V.push([0, 89.7, 1.3e6, 1, -110, .1], [0, -89.7, 1.6e6, 1, -110, .1]);
    return flowOf('saturn', 5.82e7, 1.6378e-4, SAT, { Ld: 1.9e6, vortices: V, storms: 60, stormQ: .2, stormR: [4e5, 1.1e6], drag: 60, seed, ny, stormLat: [[-90, .3], [-60, 1], [-35, 1.6], [-20, .2], [20, .2], [35, 1.6], [60, 1], [74, .1], [90, .1]], ...more });
  },
  neptune: (ny = 512, seed = 5, more = {}) => flowOf('neptune', 2.4622e7, 1.083e-4, NEP, { Ld: 1.3e6, vortices: [[-35, -21, 3.3e6, 1.8, 130, 0], [70, -54, 1.1e6, 1.3, 60, 0]], storms: 8, stormQ: .6, stormR: [4e5, 1e6], dt: 2700, drag: 40, spinup: 12, keep: 9, seed, ny, ...more }),
  // A hot Jupiter, one face to its star; a small Neptune under white cloud. THEORETICAL.
  hot: (ny = 256, seed = 5, more = {}) => flowOf('hot', 7.9e7, 3.3e-5, [[-90, 0], [-65, -250], [-45, -500], [-25, 900], [0, 3600], [25, 900], [45, -500], [65, -250], [90, 0]], { Ld: 1.4e7, storms: 6, stormR: [3e6, 9e6], stormQ: .8, stormLife: .6, dt: 1200, drag: 5, pull: 2, spinup: 5, keep: 3.2, smooth: 3, hold: 0, seed, ny, ...more }),
  losing: (...a) => FLOWS.puffy(...a),
  // One blown up by its star's heat; one that lost its hydrogen; one that turns in four hours; a brown dwarf, which glows by its own heat. THEORETICAL.
  puffy: (ny = 256, seed = 5, more = {}) => flowOf('puffy', 1.2e8, 1.6e-5, [[-90, 0], [-50, -300], [0, 2200], [50, -300], [90, 0]], { Ld: 3e7, storms: 3, stormR: [5e6, 1.4e7], stormQ: .8, dt: 1800, drag: 5, pull: 2, spinup: 6, keep: 3.2, smooth: 4, seed, ny, ...more }),
  helium: (ny = 256, seed = 5, more = {}) => flowOf('helium', 2.6e7, 3e-5, [[-90, 0], [-55, 90], [-25, -40], [0, 350], [25, -40], [55, 90], [90, 0]], { Ld: 3e6, storms: 5, stormR: [6e5, 2e6], stormQ: .5, dt: 2400, drag: 8, pull: 4, spinup: 9, keep: 6.2, smooth: 3, seed, ny, ...more }),
  spinner: (ny = 512, seed = 5, more = {}) => flowOf('spinner', 7.4e7, 4.2e-4, SPUN, { Ld: 1.3e6, storms: 120, stormR: [4.5e5, 1.1e6], stormQ: .3, dt: 3600, drag: 30, pull: 8, spinup: 12, keep: 6.2, smooth: 1, seed, ny, ...more }),
  dwarf: (ny = 512, seed = 5, more = {}) => flowOf('dwarf', 7e7, 4e-4, DWARF, { Ld: 1.9e6, storms: 170, stormR: [7e5, 1.7e6], stormQ: .35, dt: 3600, drag: 12, pull: 6, spinup: 9, keep: 4.2, smooth: 1.5, seed, ny, ...more }),
  veiled: (ny = 256, seed = 5, more = {}) => flowOf('subneptune', 1.6e7, 2.2e-5, [[-90, 0], [-60, 60], [-30, -30], [0, 220], [30, -30], [60, 60], [90, 0]], { Ld: 2.5e6, storms: 8, stormR: [5e5, 1.6e6], stormQ: .6, dt: 2400, drag: 8, pull: 4, spinup: 10, keep: 6.2, smooth: 3, seed, ny, ...more }),
  uranus: (ny = 512, seed = 5, more = {}) => flowOf('uranus', 2.5362e7, 1.0124e-4, URA, { Ld: 1.3e6, storms: 5, stormQ: .35, stormR: [4e5, 9e5], dt: 3600, drag: 30, spinup: 20, keep: 9, seed, ny, ...more }),
};

/** Latitude, cloud 0 to 1, dye 0 to 1, strength of the eddies below the grid. */
export type Band = readonly [lat: number, cloud: number, dye: number, rough: number];
/** A wave in a jet: latitude, width (rad), strength m2/s, how many round the planet, drift rad/s; and how much it clears the cloud. */
export type Wave = readonly [lat: number, wide: number, much: number, n: number, drift: number];
export interface Kind {
  name: KindName; /** Polar flattening; scale height of its air, m. */ flat: number; airM: number;
  bands: readonly Band[]; waves: readonly Wave[]; clears: readonly number[]; /** Size m, speed m/s, life in days. */ eddies: readonly (readonly [number, number, number])[];
  /** Days that air remembers where it was, for bands and for storms; days traced back; km from belt to zone. */
  memory: readonly [number, number]; window: number; relief: number;
  /** Depths of the upper cloud and amounts of dye that columns were solved for. */
  depths: readonly number[]; dyes: readonly number[];
  /** Last small steps of colour to the measured albedos, on X, Y and Z (views.py GAIN; none: as solved), and how far white cloud throws a shadow, radii. */
  gain?: readonly [x: number, y: number, z: number]; cast: number;
  /** Lives of its three noises, days, and how much larger they are. */
  lives?: readonly [number, number, number]; scale?: number;
  /** No columns: light in closed form. Share that one meeting leaves of light at .40, .55 and .70 um, of cloud and of clear air; warmth of day and night over its own mean; how far east the hottest place lies, deg; how much its noise shows in the cloud, and how far the day clears that. */
  far?: { cloud: readonly [number, number, number]; clear: readonly [number, number, number]; day: number; night: number; shift: number; streak: number; dayClear: number; /** Of one that glows by itself: warmth of its cloud and of the gaps in it, K. */ own?: readonly [cloud: number, gap: number]; /** Its air streams away from its star in a tail. */ tail?: true };
}
const rad = (d: number) => d * Math.PI / 180;
const JB: Band[] = [[-90, .30, .30, .5], [-80, .28, .34, .4], [-74, .42, .26, .6], [-68, .36, .40, .7], [-63, .56, .24, .7], [-58, .36, .46, .8], [-53, .42, .44, .8], [-49, .62, .24, .8], [-44, .62, .30, .6], [-40, .48, .46, .6], [-36.5, .70, .22, .5], [-33, .52, .42, .5], [-30, .56, .38, .5], [-27, .82, .12, .3], [-21.5, .92, .06, .3], [-19.6, .22, .86, .8], [-16.5, .30, .74, 1], [-14, .52, .46, 1], [-11.5, .28, .80, .9], [-8.5, .14, .95, .5], [-6.6, .55, .45, .3], [-5, .88, .13, .2],
  [-2, .84, .22, .15], [-.4, .74, .30, .15], [1, .82, .20, .15], [5, .84, .14, .25], [7, .6, .3, .4], [8.6, .13, .95, .5], [12, .10, 1.1, .9], [15.5, .2, .9, .7], [17.4, .8, .12, .3], [21.5, .93, .05, .2], [23.2, .42, .72, .2], [25, .34, .74, .35], [27.5, .62, .32, .4], [31.5, .78, .16, .4], [35, .5, .46, .5], [38.5, .46, .44, .5], [42, .64, .24, .5], [47, .36, .48, .7], [51.5, .56, .28, .8], [57, .34, .48, .8], [62, .52, .28, .7], [67, .36, .42, .7], [73, .42, .28, .6], [80, .28, .36, .4], [90, .30, .32, .5]];
const SB: Band[] = [[-90, .4, .5, .4], [-78, .5, .55, .3], [-70, .6, .5, .3], [-62, .5, .55, .3], [-55, .66, .45, .3], [-48, .5, .6, .3], [-42, .66, .5, .3], [-35, .52, .62, .3], [-28, .7, .55, .2], [-20, .6, .75, .15], [-12, .78, .5, .1], [-4, .92, .30, .05], [0, .95, .26, .05], [4, .92, .30, .05], [12, .78, .5, .1], [20, .62, .75, .15], [28, .7, .55, .2], [34, .5, .66, .3], [41, .66, .5, .3], [47, .48, .62, .3], [54, .66, .46, .3], [61, .5, .58, .3], [67, .58, .5, .3], [73.5, .46, .52, .2], [76, .62, .4, .15], [78.5, .36, .62, .2], [84, .4, .6, .3], [88.7, .2, .75, .2], [90, .2, .8, .1]];
const NB: Band[] = [[-90, .10, .2, .3], [-72, .06, .30, .3], [-60, 0, .45, .3], [-48, .10, .34, .3], [-38, .12, .2, .3], [-25, .04, .22, .3], [-8, 0, .12, .2], [8, 0, .16, .2], [27, .10, .2, .3], [45, .03, .34, .3], [70, .03, .25, .3], [90, .05, .2, .3]];
const UB: Band[] = [[-90, 0, .62, .2], [-45, 0, .55, .2], [-15, 0, .42, .2], [0, 0, .30, .2], [20, 0, .38, .2], [38, .02, .34, .2], [45, .05, .12, .2], [60, .09, .04, .2], [80, .11, 0, .2], [90, .10, .02, .2]];
const DEPTHS = [1.2, 4, 12, 36], DYES = [0, .5, 1.3, 2.8, 5.5], ICE = [0, .3, 1.6, 9], DARK = [0, 2.7, 5.5];
/** What the kinds without columns share. */
const BARE = { flat: 0, waves: [], clears: [], memory: [2.5, .7], window: 5, relief: 0, depths: [0, 1], dyes: [0, 1], cast: 0, lives: [2, .8, .3], scale: 1 } as const;
const KNOWN: Record<Exclude<KindName, 'losing'>, Kind> = {
  jupiter: { name: 'jupiter', flat: .0649, airM: 27000, bands: JB, waves: [[rad(7.4), rad(2.1), 1.5e8, 10, 103 / 7e7]], clears: [1], eddies: [[1.1e6, 11, 1], [5e5, 7, .5], [2.3e5, 4, .25]], memory: [3, 1], window: 7, relief: 26, depths: DEPTHS, dyes: DYES, cast: 0 },
  saturn: { name: 'saturn', flat: .098, airM: 59500, bands: SB, waves: [[rad(76), rad(3.2), 1.15e8, 6, 0]], clears: [0], eddies: [[9e5, 5, 1], [4e5, 3, .5]], memory: [3, 1], window: 7, relief: 30, depths: DEPTHS, dyes: DYES, gain: [1.17, 1.17, .89], cast: 0 },
  neptune: { name: 'neptune', flat: .0171, airM: 20000, bands: NB, waves: [], clears: [], eddies: [[1.4e6, 22, .8], [6e5, 12, .4]], memory: [3, .8], window: 5, relief: 14, depths: ICE, dyes: DARK, gain: [.96, 1, 1.06], cast: .0024 },
  hot: { name: 'hot', flat: 0, airM: 253700, bands: [[-90, .7, 0, .6], [-50, .6, 0, .7], [-25, .5, 0, .5], [0, .35, 0, .3], [25, .5, 0, .5], [50, .6, 0, .7], [90, .7, 0, .6]], waves: [], clears: [], eddies: [[6e6, 260, .3], [2.5e6, 160, .15], [1e6, 90, .07]], memory: [1.2, .5], window: 2.4, relief: 0, depths: [0, 1], dyes: [0, 1], cast: 0, lives: [.8, .35, .15], scale: 5.925,
    far: { cloud: [.80, .90, .93], clear: [.50, .14, .10], day: 1.37, night: .7, shift: 18, streak: .25, dayClear: .8 } },
  veiled: { name: 'veiled', flat: 0, airM: 52800, bands: [[-90, .75, 0, .5], [-60, .5, 0, .7], [-35, .65, 0, .6], [-12, .45, 0, .4], [0, .85, 0, .3], [12, .45, 0, .4], [35, .65, 0, .6], [60, .5, 0, .7], [90, .75, 0, .5]], waves: [], clears: [], eddies: [[9e5, 14, .8], [4e5, 9, .4], [1.8e5, 5, .2]], memory: [2.5, .7], window: 5, relief: 0, depths: [0, 1], dyes: [0, 1], cast: 0, lives: [2, .8, .3], scale: 1,
    far: { cloud: [.93, .985, .985], clear: [.90, .93, .62], day: 0, night: 0, shift: 0, streak: .4, dayClear: 0 } },
  puffy: { ...BARE, name: 'puffy', airM: 1.622e6, bands: [[-90, .6, 0, .5], [0, .55, 0, .3], [90, .6, 0, .5]], eddies: [[9e6, 200, .4], [3e6, 120, .2]], memory: [1.2, .5], window: 2.4, lives: [.8, .35, .15], scale: 9,
    far: { cloud: [.80, .93, .96], clear: [.90, .72, .55], day: 1500 / 1346, night: 950 / 1346, shift: 12, streak: .25, dayClear: .25 } },
  helium: { ...BARE, name: 'helium', airM: 109600, bands: [[-90, .35, 0, .4], [-40, .12, 0, .4], [0, .28, 0, .2], [40, .12, 0, .4], [90, .35, 0, .4]], eddies: [[1.3e6, 18, .8], [5e5, 10, .4]],
    far: { cloud: [.94, .985, .985], clear: [.975, .93, .86], day: 0, night: 0, shift: 0, streak: .10, dayClear: 0 } },
  spinner: { ...BARE, name: 'spinner', flat: .30, airM: 18200, bands: steps(-90, 91, 3.2).map((l): Band => { const r = rad(l); return [l, Math.min(Math.max(.5 + .40 * Math.sin(r * 28 + .6) + .28 * Math.sin(r * 17 + 2) + .18 * Math.sin(r * 47), .02), 1) * Math.cos(r) ** .4, 0, .7]; }), eddies: [[9e5, 9, .9], [4e5, 6, .45], [1.8e5, 3.5, .2]], scale: 7.4 / 6,
    far: { cloud: [.955, .992, .996], clear: [.62, .84, .95], day: 0, night: 0, shift: 0, streak: .12, dayClear: 0 } },
  dwarf: { ...BARE, name: 'dwarf', flat: .06, airM: 4880, bands: steps(-90, 91, 5.5).map((l): Band => [l, .30 + .42 * Math.exp(-((l / 24) ** 2)) + .14 * Math.sin(rad(l) * 16), 0, .8]), eddies: [[1.6e6, 24, .6], [7e5, 15, .3], [3e5, 9, .15]], window: 3.8, scale: 1.75,
    far: { cloud: [.3, .3, .3], clear: [.02, .02, .02], day: 0, night: 0, shift: 0, streak: .15, dayClear: 0, own: [1180, 1750] } },
  uranus: { name: 'uranus', flat: .0229, airM: 27700, bands: UB, waves: [], clears: [], eddies: [[1.4e6, 9, 1.5], [6e5, 5, .7]], memory: [4, 1], window: 5, relief: 20, depths: ICE, dyes: DARK, gain: [1, 1.04, 1.02], cast: 0 },
};
/** One that loses its air is a puffy one, with its weather, under a small red star. */
export const KINDS: Record<KindName, Kind> = { ...KNOWN, losing: { ...KNOWN.puffy, name: 'losing', far: { ...KNOWN.puffy.far!, clear: [.93, .80, .5], tail: true } } };
