/** The old pictures of giants with rings (views.py and finals.sh of cloud/ringed-giants and cloud/planet-giants) as scenes and cameras of the engine: for proofs (tools/planetary) and for pictures. */
import { PC_PER_KM, childFrame } from '../../src/core/frames';
import type { CameraState } from '../../src/core/camera';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../src/photometric/milky-way';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { AU_M, SUN_RADIUS_M, type BodyScene, type Sphere } from '../../src/photometric/body/scene';
import type { V3 } from '../../src/photometric/body/light';
import type { Ring } from '../../src/universe/systems/record';
import { livingSphere } from '../../src/photometric/body/living/scenes';
import { place } from '../body/poses';

/** The giants that have old pictures at a camera of their own. */
type KindName = 'jupiter' | 'saturn' | 'neptune' | 'uranus' | 'hot' | 'veiled' | 'puffy' | 'helium' | 'spinner' | 'dwarf';
type P3 = readonly [number, number, number];
interface Moon { at: P3; r: number; albedo: number }
/** Places in equatorial radii on the planet's own axes, directions as latitude and longitude, deg; `fov` across the picture; `roll` turns the camera. */
interface View { kind: KindName; eye: P3; look: P3; fov: number; sun: readonly [lat: number, lon: number]; roll?: number; rings: boolean; moons?: readonly Moon[] }
/** `star`: its warmth, K, and its size over the Sun's, where it is no Sun. */
const FACTS: Record<KindName, { radiusM: number; au: number; gravity: number; day: number; warmth: number; star?: readonly [kelvin: number, suns: number] }> = {
  hot: { radiusM: 7.9e7, au: .035, gravity: 21, day: 190400, warmth: 1500, star: [5700, 1.1] }, puffy: { radiusM: 1.2e8, au: .045, gravity: 3, day: 392700, warmth: 1346, star: [5900, 1.2] }, veiled: { radiusM: 1.6e7, au: .09, gravity: 12, day: 285600, warmth: 343, star: [3300, .38] },
  helium: { radiusM: 2.6e7, au: .05, gravity: 9, day: 209400, warmth: 498, star: [4600, .7] }, spinner: { radiusM: 7.4e7, au: 1.6, gravity: 24.8, day: 14960, warmth: 125, star: [6800, 1.4] }, dwarf: { radiusM: 7e7, au: 1e4, gravity: 1000, day: 15700, warmth: 1350, star: [3000, .1] },
  jupiter: { radiusM: 7.1492e7, au: 5.2, gravity: 24.8, day: 35730, warmth: 125 }, saturn: { radiusM: 6.0268e7, au: 9.58, gravity: 10.44, day: 38362, warmth: 95 },
  uranus: { radiusM: 2.5559e7, au: 19.2, gravity: 8.87, day: 62064, warmth: 58 }, neptune: { radiusM: 2.4764e7, au: 30.1, gravity: 11.15, day: 57996, warmth: 59 } };
const RAD = Math.PI / 180, dir = (lat: number, lon: number): P3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)], at = (lat: number, lon: number, d: number): P3 => dir(lat, lon).map(x => x * d) as unknown as P3;
const inPlane = (r: number, lon: number, R: number, albedo = .72): Moon => ({ at: at(0, lon, r), r: R, albedo });
/** giants.py `globe`: the eye far off over lon, lat; the star `phase` to the right and `tilt` up of it; moons by right, up and toward the eye. Its picture is square, 1.08 radii each way. */
const FAR = 400;
function whole(kind: KindName, lon: number, lat: number, phase: number, tilt = 8, moons: readonly (readonly [x: number, y: number, z: number, r: number, albedo: number])[] = [], half = 1.08): View {
  const f = dir(lat, lon), r: P3 = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0], u: P3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], a = phase * RAD, t = tilt * RAD, s = [0, 1, 2].map(i => Math.sin(a) * Math.cos(t) * r[i]! + Math.sin(a) * Math.sin(t) * u[i]! + Math.cos(a) * f[i]!), l = Math.hypot(...s);
  return { kind, eye: at(lat, lon, FAR), look: [0, 0, 0], fov: 2 * Math.atan(half / FAR) / RAD, sun: [Math.asin(s[2]! / l) / RAD, Math.atan2(s[1]!, s[0]!) / RAD], rings: false, moons: moons.map(([x, y, z, R, albedo]) => ({ at: [0, 1, 2].map(i => x * r[i]! + y * u[i]! + z * f[i]!) as unknown as P3, r: R, albedo })) };
}
export const OLD_VIEWS: Record<string, View> = {
  'saturn-lit': { kind: 'saturn', eye: at(20, 25, 14), look: [0, 0, -.06], fov: 20.5, sun: [24, 72], rings: true, moons: [inPlane(4.89, 2, .0088), inPlane(3.08, 62, .0033), inPlane(3.95, 176, .0042)] },
  'saturn-unlit': { kind: 'saturn', eye: at(-17, 25, 14), look: [0, 0, .1], fov: 20.5, sun: [16, 78], rings: true, moons: [inPlane(4.89, 50, .0088), inPlane(3.95, -4, .0042)] },
  'saturn-bands': { kind: 'saturn', eye: at(-9, 30, 6), look: [.62, .36, -.42], fov: 17, sun: [21, 62], rings: true },
  'neptune': { kind: 'neptune', eye: at(-16, -12, 14), look: [0, 0, 0], fov: 16, sun: [-26, 12], roll: -26, rings: true },
  'uranus': { kind: 'uranus', eye: at(17, 20, 14), look: [0, 0, 0], fov: 18.5, sun: [31, 47], roll: 97, rings: true },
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
  const F = FACTS[v.kind], R = F.radiusM, sun = dir(...v.sun), flip = (p: P3, k = 1): V3 => [p[0] * k, -p[1] * k, p[2] * k], W = flip(sun, -F.au * AU_M), add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const planet = { seed: 5, gravity: F.gravity, age: 4.5, water: 0, warmth: F.warmth, pressure: 1e5, gases: { h2: .86, he: .136, ch4: .003 }, haze: 0, hazeKind: 'tar' as const, day: F.day, tilt: 0, giant: true, like: v.kind };
  const ball: Sphere = { ...livingSphere(planet, 'world', W, R), spin: { pole: [0, 0, 1], periodS: F.day }, ...(v.rings ? { ring: scaled(v.kind, R) } : {}) };
  const k = 3.2 / (1e3 * MILKY_WAY_KPC_PER_UNIT), d = galacticDirection(40, 12), frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `old-${name}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + d[i]! * k) as V3, radius: 80 * AU_M });
  const scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [{ id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M * (F.star?.[1] ?? 1), temperatureK: F.star?.[0] ?? 5772 }, ball, ...(v.moons ?? []).map((m, i): Sphere => ({ id: `moon ${i}`, position: add(W, flip(m.at, R)), radiusM: m.r * R, temperatureK: 0, albedo: m.albedo, spin: { pole: [0, 0, 1], periodS: 1e6 } }))] };
  const to = v.look.map((x, i) => x - v.eye[i]!) as unknown as P3, fovY = 2 * Math.atan(Math.tan(v.fov * RAD / 2) * height / width) / RAD, roll = (v.roll ?? 0) * RAD;
  // The old camera turns about its line of sight: its up is that of the pole, turned.
  const l = Math.hypot(...to), f = to.map(x => x / l), up0 = [-f[0]! * f[2]!, -f[1]! * f[2]!, 1 - f[2]! * f[2]!], n = Math.hypot(...up0), u = up0.map(x => x / n), r = [f[1]! * u[2]! - f[2]! * u[1]!, f[2]! * u[0]! - f[0]! * u[2]!, f[0]! * u[1]! - f[1]! * u[0]!], up = [0, 1, 2].map(i => -Math.sin(roll) * r[i]! + Math.cos(roll) * u[i]!) as unknown as P3;
  return { scene, camera: place(scene, MILKY_WAY_KPC_PER_UNIT, add(W, flip(v.eye, R)), flip(to), flip(up), fovY), view: v, radiusM: R, au: F.au };
}
