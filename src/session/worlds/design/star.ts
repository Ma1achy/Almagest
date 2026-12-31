import { childFrame, PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { add, cross, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { astronomicalUnitM, parsecM } from '../../../core/physics/constants';
import type { BodyScene, Sphere } from '../../../engine/simulate/worlds/scene';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import { formSystem } from '../../../universe/systems/make';
import type { Spec, StarSystem } from '../../../universe/systems/record';
import { apart } from '../../../universe/systems/stars/feeding/record';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import { sceneFrame } from '../../../universe/time/scene-frames';
import type { Moment } from '../../../universe/time/clock';
import { placed } from '../../star-systems/scene';

type Ruler = 'radius' | 'apart' | 'gravity' | 'parsec';
type Made = Pick<Spec, 'compact'> | Required<Pick<Spec, 'fed' | 'disc' | 'mass'>>;
interface StarDesign {
  readonly name: string;
  readonly of: Made;
  readonly in: Ruler;
  readonly eye: Vector3;
  readonly at?: Vector3;
  readonly up?: Vector3;
  readonly acrossDeg: number;
  readonly aspect: number;
}

const orbit = (from: number, poleDeg: number, roundDeg: number, at: Vector3 = [0, 0, 0]): Vector3 => {
  const pole = poleDeg * Math.PI / 180, round = roundDeg * Math.PI / 180;
  return add(at, [Math.sin(pole) * Math.cos(round), Math.sin(pole) * Math.sin(round), Math.cos(pole)], from);
};
const paired = (name: string, compact: string, from: number, poleDeg: number, roundDeg: number, acrossDeg: number, at: Vector3 = [.4, 0, 0]): StarDesign =>
  ({ name, of: { compact }, in: 'apart', eye: orbit(from, poleDeg, roundDeg, at), at, acrossDeg, aspect: 16 / 9 });
const disc = (name: string, state: 'thin' | 'opaque' | 'thick', mass: number, fed: number, from: number, poleDeg: number, acrossDeg: number): StarDesign =>
  ({ name, of: { fed, disc: state, mass }, in: 'gravity', eye: orbit(from, poleDeg, 90), acrossDeg, aspect: 16 / 9 });
const sunward = (from: number): Vector3 => scale(unit([1, .2, .12]), from);

// source: cloud/stars-look-3 stars-look/scenes.py, cloud/disc-volume-4 disc-volume/shots.py (VIEWS), cloud/compact-look-4 compact-look/scenes3.py (VIEWS3)
const STARS: Readonly<Record<string, StarDesign>> = {
  'star-sun': { name: 'Sun', of: { compact: 'sun' }, in: 'radius', eye: sunward(7), acrossDeg: 22, aspect: 1 },
  'star-sun-ejection': { name: 'Sun throwing out gas', of: { compact: 'sun-ejection' }, in: 'radius', eye: sunward(30), acrossDeg: 28, aspect: 1.5 },
  'star-sun-eclipse': { name: 'Sun at a total eclipse', of: { compact: 'sun-eclipse' }, in: 'radius', eye: sunward(16), acrossDeg: 26, aspect: 1.5 },
  'star-supergiant': { name: 'Red supergiant', of: { compact: 'supergiant-deep' }, in: 'radius', eye: [0, -9, 1.2], acrossDeg: 24, aspect: 1 },
  'star-red-dwarf': { name: 'Fast red dwarf', of: { compact: 'red-dwarf' }, in: 'radius', eye: [0, -7, 1.6], acrossDeg: 24, aspect: 1 },
  'star-brown-dwarf': { name: 'Brown dwarf', of: { compact: 'brown-dwarf' }, in: 'radius', eye: [0, -7, 1.9], acrossDeg: 22, aspect: 1 },
  'star-carbon': { name: 'Carbon star in its dust', of: { compact: 'carbon-star' }, in: 'radius', eye: [-20, -230, 40], acrossDeg: 36, aspect: 4 / 3 },
  'star-o': { name: 'O star with its wind', of: { compact: 'o-star' }, in: 'radius', eye: [-4, -17, 13], acrossDeg: 32, aspect: 1.5 },
  'star-fast': { name: 'Fast flattened star', of: { compact: 'fast-star' }, in: 'radius', eye: [-1.6, -9, 3.1], acrossDeg: 38, aspect: 1 },
  'star-rubble': { name: 'White dwarf with a ring of rubble', of: { compact: 'white-dwarf-rubble' }, in: 'radius', eye: [-14, -118, 21], acrossDeg: 42, aspect: 1.6 },
  'star-pair-outburst': paired('Dwarf nova in outburst', 'dwarf-nova', 3, 62, -62, 38),
  'star-pair-quiet': paired('Dwarf nova between outbursts', 'dwarf-nova-quiet', 3, 62, -62, 38),
  'star-pair-polar': paired('Magnetic white dwarf with no disc', 'polar', 2.1, 72, -70, 42, [.42, 0, 0]),
  'hole-thin-5': disc('Thin disc from five degrees above it', 'thin', 4.5e10, 1e-4, 60, 85, 48),
  'hole-thin-30': disc('Thin disc from thirty degrees above it', 'thin', 4.5e10, 1e-4, 75, 60, 44),
  'hole-opaque-5': disc('Opaque disc from five degrees above it', 'opaque', 4.5e10, 6e-4, 60, 85, 48),
  'hole-opaque-30': disc('Opaque disc from thirty degrees above it', 'opaque', 4.5e10, 6e-4, 75, 60, 44),
  'hole-thick-30': disc('Thick disc from thirty degrees above it', 'thick', 9e10, .4, 75, 60, 44),
};
export const starDesignNames = Object.keys(STARS);

const specOf = (of: Made): Spec => ({ seed: 1, mass: 1, age: 4.57, metals: 0, ...of });

function rulerM(ruler: Ruler, sphere: Sphere, system: StarSystem): number {
  switch (ruler) {
    case 'radius': return sphere.radiusM;
    case 'apart': return sphere.eats ? apart(sphere.eats.feeds) : sphere.radiusM;
    case 'gravity': return gravityRadius(system.bodies[0]!.mass);
    case 'parsec': return parsecM;
  }
}

function axesOf(sphere: Sphere): readonly number[] {
  return sphere.eats?.axes ?? sphere.hole?.axes ?? sphere.compact?.still ?? sphere.gassy?.axes ?? sphere.star?.axes ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

// source: common.py and look.py Camera, the angle of an original lies across its picture
const uprightDeg = ({ acrossDeg, aspect }: StarDesign) => 360 / Math.PI * Math.atan(Math.tan(acrossDeg * Math.PI / 360) / aspect);

export function designedStar(id: string) {
  const design = Object.hasOwn(STARS, id) ? STARS[id] : undefined;
  if (!design) return;
  const system = formSystem(specOf(design.of));
  const first = placed(system, childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3 }), 0n, null);
  const sphere = first.spheres[0]!, unitM = rulerM(design.in, sphere, system), axes = axesOf(sphere);
  const turned = ([x, y, z]: Vector3): Vector3 => [0, 1, 2].map(k => x * axes[k]! + y * axes[3 + k]! + z * axes[6 + k]!) as Vector3;
  const inScene = (point: Vector3): Vector3 => add(sphere.position, turned(point), unitM);
  const eye = inScene(design.eye), fwd = unit(sub(inScene(design.at ?? [0, 0, 0]), eye));
  const pole = turned(design.up ?? [0, 0, 1]), up = unit(cross(cross(fwd, pole), fwd));
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [...SUN_POSITION] as Vector3,
    radius: Math.max(40 * astronomicalUnitM, 400 * unitM) });
  const at = (time: Moment, own = frame): BodyScene => placed(system, own, time, null);
  return { name: design.name, seed: system.spec.seed, body: sphere.id, at,
    scene: { ...at(0n), look: { eye, fwd, up, fov: uprightDeg(design) } } };
}
