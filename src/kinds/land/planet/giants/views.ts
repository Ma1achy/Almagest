// source: cloud/ringed-giants views.py and invented.py, cloud/planet-giants finals.sh, near.py and giants.py: the cameras and stars of the original pictures
import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { meanRadiusM } from '../../../../core/physics/dynamics/figure';
import { childFrame, PC_PER_KM } from '../../../../core/physics/frames/coordinates';
import { AU_M, livingSphere, SUN_RADIUS_M, type BodyScene } from '../../../../engine/simulate/worlds/scene';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../../makers/cosmos/galaxy/catalogue/milky-way';
import { JUPITER, WORLDS, type Planet } from '../../../../makers/land/planet-sites/living/record';
import type { Ring } from '../../../../universe/systems/record';
import { sceneFrame } from '../../../../universe/time/scene-frames';

type Known = 'jupiter' | 'saturn' | 'uranus' | 'neptune';
type Place = readonly [latitudeDeg: number, longitudeDeg: number];
interface Giant { readonly planet: Planet; readonly equatorM: number; readonly au: number; readonly ring?: Ring }
export interface GiantView {
  readonly id: string;
  readonly name: string;
  readonly body: Known;
  readonly ring?: Ring['like'];
  readonly eye: Vector3;
  readonly look: Vector3;
  readonly up: Vector3;
  readonly star: Vector3;
  readonly acrossDeg: number;
  readonly shape: number;
}

const RAD = Math.PI / 180;
const upright = { tilt: 0, lean: 0 };
const ringed = (radiusM: number, inner: number, outer: number, depth: number, ice: number, like: NonNullable<Ring['like']>): Ring =>
  ({ inner: inner * radiusM, outer: outer * radiusM, depth, ice, seed: 7, like });
// source: NASA planetary fact sheets, equatorial radii, flattenings and distances; views.py AU
const GIANTS: Record<Known, Giant> = {
  jupiter: { planet: { ...JUPITER, ...upright }, equatorM: 7.1492e7, au: 5.2 },
  saturn: { planet: { ...WORLDS.giant, ...upright }, equatorM: 6.0268e7, au: 9.58, ring: ringed(6.0268e7, 1.11, 2.35, 1.1, .93, 'saturn') },
  uranus: { planet: { ...WORLDS.giant, ...upright, like: 'uranus', seed: 6, gravity: 8.87, warmth: 59, day: 62064, flattening: 0.02293 }, equatorM: 2.5559e7, au: 19.2, ring: ringed(2.5559e7, 1.6, 2.02, .4, .05, 'uranus') },
  neptune: { planet: { ...WORLDS.giant, ...upright, like: 'neptune', seed: 9, gravity: 11.15, warmth: 59, day: 57996, flattening: 0.01708 }, equatorM: 2.4764e7, au: 30.1, ring: ringed(2.4764e7, 1.65, 2.57, .004, .05, 'neptune') },
};
const REACH: Partial<Record<NonNullable<Ring['like']>, readonly [number, number]>> = { young: [1.25, 3.1] };

export function toward([latitudeDeg, longitudeDeg]: Place): Vector3 {
  const a = latitudeDeg * RAD, b = longitudeDeg * RAD;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}

function rolled(eye: Vector3, look: Vector3, rollDeg: number, up: Vector3 = [0, 0, 1]): Vector3 {
  const forward = unit(sub(look, eye)), right = unit(cross(forward, up)), above = cross(right, forward);
  return add(scale(above, Math.cos(rollDeg * RAD)), right, -Math.sin(rollDeg * RAD));
}

type Ringed = readonly [body: Known, eye: readonly [...Place, number] | { readonly placed: Vector3 }, acrossDeg: number, star: Place, look: Vector3, rollDeg?: number, ring?: Ring['like']];
const RINGED: Readonly<Record<string, Ringed>> = {
  'saturn-lit': ['saturn', [20, 25, 14], 20.5, [24, 72], [0, 0, -.06]],
  'saturn-unlit': ['saturn', [-17, 25, 14], 20.5, [16, 78], [0, 0, .1]],
  'saturn-edge': ['saturn', [1.1, 20, 15], 19.5, [-17, 52], [0, 0, 0], 8],
  'saturn-backlit': ['saturn', [-11.8, 180.7, 34], 14.5, [11, 0], [0, 0, 0]],
  'saturn-crescent': ['saturn', [13, -52, 12.5], 23, [20, 76], [0, 0, 0]],
  'saturn-pole': ['saturn', [68, 30, 13], 22, [26, 78], [0, 0, 0]],
  'saturn-bands': ['saturn', [-9, 30, 6], 17, [21, 62], [.62, .36, -.42]],
  'rings-close': ['saturn', [28, -20, 5.2], 13, [24, 30], [1.3, 1.42, 0], -24],
  'rings-close-unlit': ['saturn', [-28, -20, 5.2], 13, [24, 30], [1.3, 1.42, 0], 24],
  'uranus': ['uranus', [17, 20, 14], 18.5, [31, 47], [0, 0, 0], 97],
  'uranus-crescent': ['uranus', [-21, 163, 13], 20, [30, 20], [0, 0, 0], 97],
  'uranus-close': ['uranus', [11, 28, 3.7], 27, [29, 62], [.62, .42, -.22], 72],
  'neptune': ['neptune', [-16, -12, 14], 16, [-26, 12], [0, 0, 0], -26],
  'neptune-arcs': ['neptune', [17, 180, 15], 22, [-22, 338], [0, 0, 0], -20],
  'neptune-close': ['neptune', [-24, -28, 4.2], 17, [-26, 20], [.75, -.47, -.42], -24],
  'young': ['saturn', [27, 28, 13.5], 28, [25, 78], [0, 0, -.08], -9, 'young'],
  'young-close': ['saturn', { placed: [2.75, .75, .34] }, 44, [17, 62], [1.55, 1.75, -.02], 5, 'young'],
};

// source: giants.py globe, whose picture has no perspective; ESTIMATE, from this many radii off the difference is under half a pixel
const FAR = 200;
type Whole = readonly [body: Known, eye: Place, phaseDeg: number, tiltDeg?: number, half?: number];
const WHOLE: Readonly<Record<string, Whole>> = {
  'jupiter-full': ['jupiter', [-5, -75], 18],
  'jupiter-crescent': ['jupiter', [12, -20], 122, 14],
  'saturn-full': ['saturn', [24, 20], 28, -20, 2.45],
};

// source: near.py SHOTS; the places of the pieces as ./look.ts NEAR has them
type Near = readonly [body: Known, centre: Place, star: Place, eyeKm: Vector3, lookKm: Vector3, acrossDeg: number, shape: number, radiusKm: number, northUp?: true];
const CLOSE: Readonly<Record<string, Near>> = {
  'great-spot': ['jupiter', [-22.4, -70.44], [-2, -32.44], [-9000, -23000, 13500], [1200, -700, 0], 62, .6, 70000],
  'festoons': ['jupiter', [7, -60], [0, -32], [-6000, -21000, 11000], [1000, 1500, 0], 62, .6, 70000],
  'jupiter-south-pole': ['jupiter', [-89.99, 15], [-24, 60], [0, 0, 52000], [0, 1, 0], 58, 1, 70000, true],
  'saturn-hexagon': ['saturn', [89.99, 15], [26, 60], [0, 0, 62000], [0, 1, 0], 58, 1, 58200, true],
};

function ringedView(id: string, [body, eye, acrossDeg, star, look, roll = 0, ring]: Ringed): GiantView {
  const from = 'placed' in eye ? eye.placed : scale(toward([eye[0], eye[1]]), eye[2]);
  return { id, name: id.replaceAll('-', ' '), body, ring, eye: from, look, up: rolled(from, look, roll), star: toward(star), acrossDeg, shape: .625 };
}
function wholeView(id: string, [body, eye, phaseDeg, tiltDeg = 8, half = 1.08]: Whole): GiantView {
  const front = toward(eye), right = unit(cross([0, 0, 1], front)), up = cross(front, right), a = phaseDeg * RAD, t = tiltDeg * RAD;
  const star = add(add(scale(right, Math.sin(a) * Math.cos(t)), up, Math.sin(a) * Math.sin(t)), front, Math.cos(a));
  return { id, name: id.replaceAll('-', ' '), body, eye: scale(front, FAR), look: [0, 0, 0], up, star, acrossDeg: 2 * Math.atan(half / FAR) / RAD, shape: 1 };
}
function closeView(id: string, [body, centre, star, eyeKm, lookKm, acrossDeg, shape, radiusKm, northUp]: Near): GiantView {
  const above = toward(centre), east = unit(cross([0, 0, 1], above)), north = cross(above, east);
  const at = ([x, y, z]: Vector3) => scale(add(add(scale(above, radiusKm + z), east, x), north, y), 1 / radiusKm);
  const eye = at(eyeKm), look = at(lookKm);
  return { id, name: id.replaceAll('-', ' '), body, eye, look, up: rolled(eye, look, 0, northUp ? north : above), star: toward(star), acrossDeg, shape };
}

export const GIANT_VIEWS: readonly GiantView[] = [
  ...Object.entries(RINGED).map(([id, view]) => ringedView(id, view)),
  ...Object.entries(WHOLE).map(([id, view]) => wholeView(id, view)),
  ...Object.entries(CLOSE).map(([id, view]) => closeView(id, view)),
].map(view => ({ ...view, id: 'giant-' + view.id }));

export function giantScene({ id, body, ring: like, eye, look, up, star, acrossDeg, shape }: GiantView): BodyScene {
  const { planet, equatorM, au, ring } = GIANTS[body];
  // source: ESTIMATE, a place among the stars near the Sun, off the plane of the galaxy
  const away = galacticDirection(75, 18), pc = 4.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: add(SUN_POSITION, away, pc), radius: 40 * AU_M });
  const reach = like && REACH[like];
  const rings = like && reach ? ringed(equatorM, ...reach, 1, .8, like) : ring;
  const forward = unit(sub(look, eye)), level = unit(sub(up, scale(forward, dot(up, forward))));
  return { frame, detailed: 1, time: 0n, seenIn: 'eye',
    look: { eye: scale(eye, equatorM), fwd: forward, up: level, fov: 2 * Math.atan(Math.tan(acrossDeg * RAD / 2) * shape) / RAD },
    spheres: [
      { id: 'sun a', position: scale(star, au * AU_M), radiusM: SUN_RADIUS_M, temperatureK: 5772 },
      { ...livingSphere(planet, 'world', [0, 0, 0], meanRadiusM(equatorM, planet.flattening ?? 0)), ...rings && { ring: { ...rings, kelvin: planet.warmth } } },
    ] };
}
