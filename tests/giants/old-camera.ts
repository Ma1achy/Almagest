/** The old pictures of giants with rings (views.py and finals.sh of cloud/ringed-giants and cloud/planet-giants) as scenes and cameras of the engine: for proofs (tools/planetary) and for pictures. */
import { PC_PER_KM, childFrame } from '../../src/core/frames';
import type { CameraState } from '../../src/core/camera';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../src/photometric/milky-way';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { AU_M, SUN_RADIUS_M, type BodyScene, type Sphere } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';
import { SATURN, TILTED, WARM } from '../../src/photometric/body/rings/tilted';
import type { DebrisName } from '../../src/photometric/body/rings/debris';
import type { Ring } from '../../src/universe/systems/record';
import { livingSphere } from '../../src/photometric/body/living/scenes';
import { place } from '../body/poses';

/** The giants that have old pictures at a camera of their own. */
type KindName = 'jupiter' | 'saturn' | 'neptune' | 'uranus' | 'hot' | 'veiled' | 'puffy' | 'helium' | 'spinner' | 'dwarf' | 'losing';
type P3 = readonly [number, number, number];
interface Moon { at: P3; r: number; albedo: number }
/** Places in equatorial radii on the planet's own axes, directions as latitude and longitude, deg; `fov` across the picture; `roll` turns the camera. */
interface View { kind: KindName; eye: P3; look: P3; fov: number; sun: readonly [lat: number, lon: number]; roll?: number; up?: P3; rings: boolean; like?: NonNullable<Ring['like']>; tilted?: keyof typeof TILTED; debris?: DebrisName; au?: number; inside?: { site: string; lon: number; lat: number }; moons?: readonly Moon[] }
/** `star`: its warmth, K, and its size over the Sun's, where it is no Sun. */
const FACTS: Record<KindName, { radiusM: number; au: number; gravity: number; day: number; warmth: number; star?: readonly [kelvin: number, suns: number] }> = {
  hot: { radiusM: 7.9e7, au: .035, gravity: 21, day: 190400, warmth: 1500, star: [5700, 1.1] }, puffy: { radiusM: 1.2e8, au: .045, gravity: 3, day: 392700, warmth: 1346, star: [5900, 1.2] }, veiled: { radiusM: 1.6e7, au: .09, gravity: 12, day: 285600, warmth: 343, star: [3300, .38] },
  losing: { radiusM: 1.2e8, au: .028, gravity: 3, day: 392700, warmth: 1346, star: [3400, .45] },
  helium: { radiusM: 2.6e7, au: .05, gravity: 9, day: 209400, warmth: 498, star: [4600, .7] }, spinner: { radiusM: 7.4e7, au: 1.6, gravity: 24.8, day: 14960, warmth: 125, star: [6800, 1.4] }, dwarf: { radiusM: 7e7, au: 1e4, gravity: 1000, day: 15700, warmth: 1350, star: [3000, .1] },
  jupiter: { radiusM: 7.1492e7, au: 5.2, gravity: 24.8, day: 35730, warmth: 125 }, saturn: { radiusM: 6.0268e7, au: 9.58, gravity: 10.44, day: 38362, warmth: 95 },
  uranus: { radiusM: 2.5559e7, au: 19.2, gravity: 8.87, day: 62064, warmth: 58 }, neptune: { radiusM: 2.4764e7, au: 30.1, gravity: 11.15, day: 57996, warmth: 59 } };
const RAD = Math.PI / 180, dir = (lat: number, lon: number): P3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)], at = (lat: number, lon: number, d: number): P3 => dir(lat, lon).map(x => x * d) as unknown as P3;
const far = (p: P3, d: number): P3 => p.map(x => x * d / Math.hypot(...p)) as unknown as P3, toward = (p: P3) => [Math.asin(p[2] / Math.hypot(...p)) / RAD, Math.atan2(p[1], p[0]) / RAD] as const;
const inPlane = (r: number, lon: number, R: number, albedo = .72): Moon => ({ at: at(0, lon, r), r: R, albedo });
/** giants.py `globe`: the eye far off over lon, lat; the star `phase` to the right and `tilt` up of it; moons by right, up and toward the eye. Its picture is square, 1.08 radii each way. */
const FAR = 400;
function whole(kind: KindName, lon: number, lat: number, phase: number, tilt = 8, moons: readonly (readonly [x: number, y: number, z: number, r: number, albedo: number])[] = [], half = 1.08): View {
  const f = dir(lat, lon), r: P3 = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0], u: P3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], a = phase * RAD, t = tilt * RAD, s = [0, 1, 2].map(i => Math.sin(a) * Math.cos(t) * r[i]! + Math.sin(a) * Math.sin(t) * u[i]! + Math.cos(a) * f[i]!), l = Math.hypot(...s);
  return { kind, eye: at(lat, lon, FAR), look: [0, 0, 0], fov: 2 * Math.atan(half / FAR) / RAD, sun: [Math.asin(s[2]! / l) / RAD, Math.atan2(s[1]!, s[0]!) / RAD], rings: false, moons: moons.map(([x, y, z, R, albedo]) => ({ at: [0, 1, 2].map(i => x * r[i]! + y * u[i]! + z * f[i]!) as unknown as P3, r: R, albedo })) };
}
/** near.py `view`: places in km east, north and up of a place on the giant, whose mean radius is R km. */
function low(kind: KindName, R: number, [lon, lat]: readonly [number, number], eye: P3, look: P3, fov: number, sun: readonly [lon: number, lat: number], up: P3 = [0, 0, 1]): View {
  const c = dir(lat, lon), e: P3 = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0], n: P3 = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]], on = (p: P3, k: number) => [0, 1, 2].map(i => (p[0] * e[i]! + p[1] * n[i]! + (p[2] + k) * c[i]!) / (k || 1)) as unknown as P3;
  return { kind, eye: on(eye, R), look: on(look, R), fov, sun: [sun[1], sun[0]], up: on(up, 0), rings: false };
}
/** iceviews.py `mid`: `far` km from a place on the ring (r km, phi radians), `up` degrees over its plane, from `about` degrees round it (0: from outside). */
function near(r: number, phi: number, km: number, up: number, about: number, fov: number, sun: readonly [number, number]): View {
  const K = 60268, p: P3 = [r * Math.cos(phi) / K, r * Math.sin(phi) / K, 0], e = at(up, phi / RAD + about, km / K); return { kind: 'saturn', eye: [p[0] + e[0], p[1] + e[1], e[2]], look: p, fov, sun, rings: true };
}
/** swarmviews.py `N_`: `alt` m over Saturn's ring at r m, over longitude lon; heading from outward round to the orbit's way, and pitch, degrees; drift: m outward and along. */
function among(r: number, alt: number, heading: number, pitch: number, o: { lon?: number; fov?: number; roll?: number; sun?: readonly [number, number]; drift?: readonly [number, number] } = {}): View {
  const { lon = 40, fov = 60, roll = 0, sun = [24, 74], drift = [0, 0] } = o, K = 60268e3, e = dir(0, lon), a = dir(0, lon + 90), f = dir(pitch, lon + heading), eye = [0, 1, 2].map(i => ((r + drift[0]) * e[i]! + drift[1] * a[i]!) / K + (i === 2 ? alt / K : 0)) as unknown as P3;
  return { kind: 'saturn', eye, look: [0, 1, 2].map(i => eye[i]! + f[i]! * 1e-3) as unknown as P3, fov, sun, roll, rings: true };
}
/** stills.py of cloud/giant-descent: km east, north and up of a place, yaw from north to east and pitch, degrees; the star's height and bearing there. */
function deep(site: string, [lon, lat]: readonly [number, number], sun: readonly [number, number], [x, y, z, yaw, pitch, fov]: readonly [number, number, number, number, number, number]): View {
  const R = 71492, flat = 1 - .0649, u = dir(lat, lon), e = dir(0, lon + 90), n = dir(lat + 90, lon), on = (v: P3): P3 => [0, 1, 2].map(i => v[0] * e[i]! + v[1] * n[i]! + v[2] * u[i]!) as unknown as P3, d = Math.hypot(x, y), a = d / R, k = d ? Math.sin(a) / d : 0;
  const way = on([x * k, y * k, Math.cos(a)]), high = 1 / Math.sqrt(1 + (1 / flat ** 2 - 1) * way[2] ** 2) + z / R, eye = way.map(q => q * high) as unknown as P3, look = on([Math.cos(pitch * RAD) * Math.sin(yaw * RAD), Math.cos(pitch * RAD) * Math.cos(yaw * RAD), Math.sin(pitch * RAD)]);
  return { kind: 'jupiter', eye, look: [0, 1, 2].map(i => eye[i]! + look[i]! * 1e-3) as unknown as P3, fov, sun: toward(on([Math.cos(sun[0] * RAD) * Math.sin(sun[1] * RAD), Math.cos(sun[0] * RAD) * Math.cos(sun[1] * RAD), Math.sin(sun[0] * RAD)])), up: u, rings: false, inside: { site, lon, lat } };
}
const WAKE = [-92.55, -17.2] as const;
export const OLD_VIEWS: Record<string, View> = {
  // swarmviews.py of cloud/rings-ice-2: among the pieces.
  'h10km': among(128e6, 1e4, 150, -52, { lon: 150 }), 'h1km': among(128e6, 1e3, 150, -42, { lon: 150 }), 'h100m': among(128e6, 100, 158, -24, { lon: 150 }), 'h100m-b': among(107e6, 100, 158, -24, { lon: 150 }), 'h10m': among(128e6, 13, 165, -9, { lon: 150 }),
  'sun-behind': among(107e6, 10, 205, -9), 'sun-side': among(128e6, 7, 118, -4, { roll: 5, drift: [140, -75] }), 'sun-ahead': among(128e6, 6, 30, 4, { fov: 66, drift: [140, -75] }), 'planet-from-among': among(128e6, 5, 172, 6, { fov: 72, drift: [140, -75] }), 'c-ring': among(83.2e6, 5, 160, -7), 'division': among(119.5e6, 6, 130, -10), 'a-unlit': among(128e6, -11, 140, 8, { drift: [140, -75] }), 'close-frost': among(107e6, 9.5, 130, -30, { fov: 40 }),
  // stills.py of cloud/giant-descent: from the cloud tops down.
  'jupiter-tops-low-star': deep('wake', WAKE, [7, 75], [60, -110, 45, 10, -12, 65]), 'jupiter-between-decks': deep('wake', WAKE, [25, 100], [51, -93, -3, 70, 4, 78]),
  'saturn-lit': { kind: 'saturn', eye: at(20, 25, 14), look: [0, 0, -.06], fov: 20.5, sun: [24, 72], rings: true, moons: [inPlane(4.89, 2, .0088), inPlane(3.08, 62, .0033), inPlane(3.95, 176, .0042)] },
  'saturn-unlit': { kind: 'saturn', eye: at(-17, 25, 14), look: [0, 0, .1], fov: 20.5, sun: [16, 78], rings: true, moons: [inPlane(4.89, 50, .0088), inPlane(3.95, -4, .0042)] },
  'saturn-bands': { kind: 'saturn', eye: at(-9, 30, 6), look: [.62, .36, -.42], fov: 17, sun: [21, 62], rings: true },
  'neptune': { kind: 'neptune', eye: at(-16, -12, 14), look: [0, 0, 0], fov: 16, sun: [-26, 12], roll: -26, rings: true },
  'uranus': { kind: 'uranus', eye: at(17, 20, 14), look: [0, 0, 0], fov: 18.5, sun: [31, 47], roll: 97, rings: true },
  // iceviews.py of cloud/rings-ice-2: the rings at middle distance.
  'spokes': near(106000, .80, 52000, 62, 20, 46, [5, 74]), 'spokes-bright': near(106000, .80, 52000, 28, 205, 46, [5, 74]), 'edge-waves': { ...near(136505, .8998, 1250, 38, 62, 44, [4, 80]), moons: [inPlane(136505 / 60268, .90 / RAD, 3.9 / 60268)] }, 'tall-clumps': near(117490, .752, 900, 44, 70, 36, [1.1, 62]),
  'propeller': near(134912, .93, 260, 50, 40, 34, [12, 74]), 'bending-wave': near(131860, 1.1, 2600, 40, 20, 24, [8, 74]), 'straw': near(125420, 1.0, 900, 48, 30, 30, [18, 74]), 'pan-wakes': near(133560, 1.015, 9000, 45, 60, 26, [8, 74]),
  // near.py of cloud/planet-giants.
  'great-spot': low('jupiter', 70000, [-70.441, -22.400], [-9000, -23000, 13500], [1200, -700, 0], 62, [-32.441, -2]), 'festoons': low('jupiter', 70000, [-60, 7], [-6000, -21000, 11000], [1000, 1500, 0], 62, [-32, 0]),
  'jupiter-south-pole': low('jupiter', 70000, [15, -89.99], [0, 0, 52000], [0, 1, 0], 58, [60, -24], [0, 1, 0]), 'jupiter-north-pole': low('jupiter', 70000, [15, 89.99], [0, 0, 52000], [0, 1, 0], 58, [60, 26], [0, 1, 0]), 'saturn-hexagon': low('saturn', 58200, [15, 89.99], [0, 0, 62000], [0, 1, 0], 58, [60, 26], [0, 1, 0]),
  // invented.py of cloud/ringed-giants.
  'wide': { kind: 'saturn', eye: [2350, -900, 620], look: [-100, 0, 215], fov: 60, sun: [6.5, 150], roll: -7, rings: true, like: 'wide', au: 5, moons: [inPlane(855, .62 / RAD, 1.6, .33)] }, 'wide-in': { kind: 'saturn', eye: [9.5, -4.2, 1.9], look: [-1.5, 3.4, -.55], fov: 66, sun: [17, 128], rings: true, like: 'wide', au: 5, moons: [{ at: [-19.3, 11.9, 0], r: .13, albedo: .52 }] },
  // bands.py and beyond.py of cloud/planet-giants: the night side in the planet's shadow, and a giant that loses its air.
  'jupiter-night': whole('jupiter', 200, 38, 179.9, 8, [], 1.10), 'losing-air': whole('losing', 0, 0, 95, 6, [], 2.6),
  // ringrecord.py of cloud/rings-ice-2.
  'retro-warped': { kind: 'saturn', eye: far([.42, .80, .40], 32), look: [0, 0, .1], fov: 28, sun: toward([Math.sin(-58 * RAD) * Math.cos(48 * RAD), Math.cos(-58 * RAD), -Math.sin(-58 * RAD) * Math.sin(48 * RAD)]), rings: false, tilted: 'retro-warped', au: .15 },
  'two-ways': { kind: 'saturn', eye: far([.60, .60, .36], 17), look: [0, 0, 0], fov: 24, sun: toward([-.20, .85, .42]), rings: false, tilted: 'two-ways' },
  'dense-cross': { kind: 'saturn', eye: far([.62, .50, .42], 15.5), look: [0, 0, -.05], fov: 27, sun: toward([-.60, .62, .32]), rings: false, tilted: 'dense-cross', debris: 'cross' },
  'young-debris': { kind: 'saturn', eye: far([.62, .50, .42], 15.5), look: [0, 0, -.05], fov: 27, sun: toward([-.60, .62, .32]), rings: false, debris: 'young' },
  'hot-full': whole('hot', 0, 10, 45, 6, [], 1.1), 'veiled-full': whole('veiled', 0, 10, 45, 6, [], 1.1), 'puffy-full': whole('puffy', 0, 10, 45, 6, [], 1.1), 'helium-full': whole('helium', 0, 10, 45, 6, [], 1.1), 'spinner-full': whole('spinner', 0, 10, 45, 6, [], 1.1), 'dwarf-full': whole('dwarf', 0, 10, 45, 6, [], 1.1),
  'jupiter-full': whole('jupiter', -75, -5, 18, 8, [[2.35, -.10, 5.4, .0262, .58], [-.42, .21, 9.3, .0223, .62]]), 'neptune-full': whole('neptune', -20, -22, 18), 'uranus-full': whole('uranus', 0, 40, 14),
};
/** Edges, depth and ice of the old system, for all that asks a record. */
function scaled(kind: KindName, R: number): Ring & { kelvin: number } {
  const r = ({ saturn: [1.236, 2.27, 1.1, .93], uranus: [1.64, 2.01, .4, .05], neptune: [1.69, 2.55, .003, .05], jupiter: [1.4, 1.8, 1e-6, 0] } as Partial<Record<KindName, number[]>>)[kind]! as [number, number, number, number];
  return { inner: r[0] * R, outer: r[1] * R, depth: r[2], ice: r[3], seed: 7, kelvin: FACTS[kind].warmth, ...kind === 'saturn' || kind === 'uranus' || kind === 'neptune' ? { like: kind } : {} };
}
export function oldScene(name: string, width: number, height: number): { scene: BodyScene; camera: Partial<CameraState>; view: View; radiusM: number; au: number } {
  const v = OLD_VIEWS[name]; if (!v) throw new Error(`No old view "${name}"`);
  const F = FACTS[v.kind], R = F.radiusM, au = v.au ?? F.au, sun = dir(...v.sun), flip = (p: P3, k = 1): V3 => [p[0] * k, -p[1] * k, p[2] * k], W = flip(sun, -au * AU_M), add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const planet = { seed: 5, gravity: F.gravity, age: 4.5, water: 0, warmth: F.warmth, pressure: 1e5, gases: { h2: .86, he: .136, ch4: .003 }, haze: 0, hazeKind: 'tar' as const, day: F.day, tilt: 0, giant: true, like: v.kind, ...v.inside ? { inside: v.inside } : {} };
  const ball: Sphere = { ...livingSphere(planet, 'world', W, R), spin: { pole: [0, 0, 1], periodS: F.day }, ...(v.rings ? { ring: { ...scaled(v.kind, R), ...(v.like ? { like: v.like } : {}), ...(v.like === 'wide' ? { inner: 2.1 * R, outer: 1256 * R } : {}) } } : {}), ...(v.tilted || v.debris ? { tilted: { host: v.tilted === 'retro-warped' ? WARM : SATURN, rings: v.tilted ? TILTED[v.tilted] : [], ...(v.debris ? { debris: v.debris } : {}) } } : {}) };
  const k = 3.2 / (1e3 * MILKY_WAY_KPC_PER_UNIT), d = galacticDirection(40, 12), frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `old-${name}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + d[i]! * k) as V3, radius: 80 * AU_M });
  const scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [{ id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M * (F.star?.[1] ?? 1), temperatureK: F.star?.[0] ?? 5772 }, ball, ...(v.moons ?? []).map((m, i): Sphere => ({ id: `moon ${i}`, position: add(W, flip(m.at, R)), radiusM: m.r * R, temperatureK: 0, albedo: m.albedo, spin: { pole: [0, 0, 1], periodS: 1e6 } }))] };
  const to = v.look.map((x, i) => x - v.eye[i]!) as unknown as P3, fovY = 2 * Math.atan(Math.tan(v.fov * RAD / 2) * height / width) / RAD, roll = (v.roll ?? 0) * RAD;
  // The old camera turns about its line of sight: its up is that of the pole, turned.
  const l = Math.hypot(...to), f = to.map(x => x / l), up0 = [-f[0]! * f[2]!, -f[1]! * f[2]!, 1 - f[2]! * f[2]!], n = Math.hypot(...up0), u = up0.map(x => x / n), r = [f[1]! * u[2]! - f[2]! * u[1]!, f[2]! * u[0]! - f[0]! * u[2]!, f[0]! * u[1]! - f[1]! * u[0]!], up = [0, 1, 2].map(i => -Math.sin(roll) * r[i]! + Math.cos(roll) * u[i]!) as unknown as P3;
  return { scene, camera: place(scene, MILKY_WAY_KPC_PER_UNIT, add(W, flip(v.eye, R)), flip(to), flip(v.up ?? up), fovY), view: v, radiusM: R, au };
}
