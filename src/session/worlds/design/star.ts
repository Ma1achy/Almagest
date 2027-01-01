import { rooted } from '../../../makers/cosmos/jets/pulses';
import { childFrame, PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { add, cross, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { astronomicalUnitM, parsecM, solarLuminosityW } from '../../../core/physics/constants';
import type { BodyScene, Outflow, Sphere } from '../../../engine/simulate/worlds/scene';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import { formSystem } from '../../../universe/systems/make';
import type { Spec, StarSystem } from '../../../universe/systems/record';
import { apart } from '../../../universe/systems/stars/feeding/record';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import { shellRadius } from '../../../universe/systems/stars/nova';
import { sceneFrame } from '../../../universe/time/scene-frames';
import type { Moment } from '../../../universe/time/clock';
import { broken } from '../../../core/result';
import { sunNow } from '../../../kinds/cosmos/star/sun/sunspots';
import { placed } from '../../star-systems/scene';

type Ruler = 'radius' | 'apart' | 'gravity' | 'parsec';
type Made = Pick<Spec, 'compact'> | Pick<Spec, 'mass' | 'age'> | Required<Pick<Spec, 'fed' | 'disc' | 'mass'>>;
interface StarDesign {
  readonly name: string;
  readonly of: Made & { readonly seed?: number };
  readonly in: Ruler;
  readonly reachM?: number;
  readonly over?: 'spots';
  readonly throws?: Outflow;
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
const OF_ARC = 180 / Math.PI;
const spots = (name: string, eye: Vector3, at: Vector3, up: Vector3, fov: number): StarDesign =>
  ({ name, of: { compact: 'sun', seed: 3 }, in: 'radius', over: 'spots', eye, at, up, acrossDeg: fov * OF_ARC, aspect: 1 });
const UP: Vector3 = [1, 0, 0], ACROSS: Vector3 = [0, 0, 1];
// source: cloud/stars-close stars-close/sheets.py `approach`
const EDGE = unit([1, -.02, -.016]);
// source: cloud/compact-look-4 compact-look/web.py (`crab_far`, `crab_edge`, `crab_in`), in radii of the nebula, 1.7 parsecs
const CAGE = 1.7, VIEWED = unit([-.55, -.95, .38]), JET = unit([.29, -.55, .78]), BESIDE = unit(cross(VIEWED, JET));
const caged = (name: string, eye: Vector3, at: Vector3, acrossDeg: number): StarDesign =>
  ({ name, of: { compact: 'pulsar-wind' }, in: 'parsec', reachM: CAGE * parsecM, eye: scale(eye, CAGE), at: scale(at, CAGE), acrossDeg, aspect: 16 / 9 });
// source: cloud/live-jets makers/cosmos/galaxy/physics/data/flow-young-star.flow, 768 cells of 2.424e-4 parsecs, and photoreal/docs/objects/live-jets.md; makers/cosmos/jets/pulses.ts envelopeOpticalDepthV, 3.8 through the whole cloud, half of it before the flow
const YOUNG_FLOW: Outflow = rooted({ piece: 'young-star', spectrum: 'shock', seed: 1, axis: unit([1, .22, .06]), lengthUnit: .18617, unitM: parsecM,
  lineLuminosityW: .04 * solarLuminosityW, dustScale: 1, veiledTauV: 1.9, starLuminosityW: .15 * solarLuminosityW, starTemperatureK: 4000 });
const thrown = (name: string, eye: Vector3, at: Vector3, acrossDeg: number): StarDesign =>
  ({ name, of: { mass: .6, age: .002 }, in: 'parsec', reachM: YOUNG_FLOW.lengthUnit * YOUNG_FLOW.unitM, throws: YOUNG_FLOW, eye: scale(eye, YOUNG_FLOW.lengthUnit), at: scale(at, YOUNG_FLOW.lengthUnit), acrossDeg, aspect: 16 / 9 });
const sunward = (from: number): Vector3 => scale(unit([1, .2, .12]), from);

// source: cloud/stars-look-3 stars-look/scenes.py, cloud/disc-volume-4 disc-volume/shots.py (VIEWS), cloud/compact-look-4 compact-look/scenes3.py (VIEWS3) and star3.py
const STARS: Readonly<Record<string, StarDesign>> = {
  'star-sun': { name: 'Sun', of: { compact: 'sun' }, in: 'radius', eye: sunward(7), acrossDeg: 22, aspect: 1 },
  'star-sun-ejection': { name: 'Sun throwing out gas', of: { compact: 'sun-ejection' }, in: 'radius', eye: sunward(30), acrossDeg: 28, aspect: 1.5 },
  'star-sun-eclipse': { name: 'Sun at a total eclipse', of: { compact: 'sun-eclipse' }, in: 'radius', eye: sunward(16), acrossDeg: 26, aspect: 1.5 },
  'star-sun-disc': { name: 'Sun, the whole disc', of: { compact: 'sun', seed: 3 }, in: 'radius', eye: [0, -14 * Math.cos(.25), 14 * Math.sin(.25)], acrossDeg: 2.5 / 14 * OF_ARC, aspect: 1 },
  'star-sun-region': spots('Sun from half a radius up', [1.5, 0, -.55], [1, 0, 0], UP, .62),
  'star-sun-spots': spots('Two spots of the Sun', [1.12, 0, 0], [1, 0, 0], ACROSS, .62),
  'star-sun-granules': spots('Granules at the edge of a spot', scale(EDGE, 1.03), unit(add(EDGE, [0, .0002, 0])), ACROSS, .75),
  'star-sun-low': spots('Low over the Sun', scale(unit([1, 0, -.115]), 1.022), unit([1, 0, -.012]), UP, .8),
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
  'star-pulsar-nebula': caged('Pulsar nebula', scale(VIEWED, 4.2), [0, 0, 0], 43),
  'star-pulsar-nebula-edge': caged('Pulsar nebula from its edge', add(scale(BESIDE, 1.02), JET, .25), add(scale(JET, .62), VIEWED, -.12), 68),
  'star-pulsar-nebula-inside': caged('Inside a pulsar nebula', add(add(scale(VIEWED, -.3), BESIDE, .42), JET, .1), add(scale(BESIDE, -.5), JET, .18), 84),
  'star-jet': thrown('Jets of a young star', [0, -1.45, .1], [0, 0, 0], 43),
  'star-jet-head': thrown('Head of a young star\'s jet', [.42, -.32, .08], [.4, .08, .02], 50),
  'star-jet-root': thrown('Root of a young star\'s jets', [-.05, -.3, .09], [0, 0, 0], 50),
  'star-neutron': { name: 'Neutron star with a hot spot and a crescent', of: { compact: 'pulsar-j0030' }, in: 'radius', eye: orbit(6.2, 54, 0), acrossDeg: 48, aspect: 16 / 9 },
  'star-neutron-crust': { name: 'Neutron star with a wound-up field', of: { compact: 'neutron-star-crust' }, in: 'radius', eye: orbit(6.2, 78, 38), acrossDeg: 48, aspect: 16 / 9 },
  'star-magnetar-flare': { name: 'Magnetar after a giant flare', of: { compact: 'magnetar-flare' }, in: 'radius', eye: orbit(9.5, 72, 100), at: [0, 0, .15], acrossDeg: 62, aspect: 16 / 9 },
  'star-nova-shell': { name: 'Shell of a nova a century old', of: { compact: 'nova-shell' }, in: 'parsec', eye: [0, -.35, .08], acrossDeg: 43, aspect: 16 / 9 },
  'hole-thin-5': disc('Thin disc from five degrees above it', 'thin', 4.5e10, 1e-4, 60, 85, 48),
  'hole-thin-0': disc('Thin disc from above', 'thin', 4.5e10, 1e-4, 75, 4, 46),
  'hole-opaque-0': disc('Opaque disc from above', 'opaque', 4.5e10, 6e-4, 75, 4, 46),
  'hole-thin-in': disc('Inside the thin disc', 'thin', 4.5e10, 1e-4, 8.5, 80, 95),
  'hole-thin-far': disc('Thin disc from far away', 'thin', 4.5e10, 1e-4, 900, 72, 24),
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

function spotAxes(sphere: Sphere): readonly number[] {
  const [largest] = [...sunNow(sphere, 0n).pairs].sort((a, b) => b.area - a.area);
  if (!largest) broken('A design over spots names a star that has them');
  const up = unit(add(largest.plus, largest.minus)), along = unit(sub(largest.plus, largest.minus));
  return [...up, ...along, ...cross(up, along)];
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
  const spotted = design.over && spotAxes(sphere);
  const own = ([x, y, z]: Vector3): Vector3 => spotted ? [0, 1, 2].map(k => x * spotted[k]! + y * spotted[3 + k]! + z * spotted[6 + k]!) as Vector3 : [x, y, z];
  const inScene = (point: Vector3): Vector3 => add(sphere.position, turned(own(point)), unitM);
  const eye = inScene(design.eye), fwd = unit(sub(inScene(design.at ?? [0, 0, 0]), eye));
  const pole = turned(own(design.up ?? [0, 0, 1])), up = unit(cross(cross(fwd, pole), fwd));
  const radius = design.in === 'parsec'
    ? Math.max(40 * astronomicalUnitM, design.reachM ?? (sphere.shell ? shellRadius(sphere.shell) : parsecM))
    : Math.max(40 * astronomicalUnitM, 400 * unitM);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [...SUN_POSITION] as Vector3, radius });
  const at = (time: Moment, inFrame = frame): BodyScene => {
    const scene = placed(system, inFrame, time, null);
    return design.throws ? { ...scene, spheres: scene.spheres.map(one => one.id === sphere.id ? { ...one, outflow: { ...design.throws!, axis: turned(design.throws!.axis as Vector3) } } : one) } : scene;
  };
  return { name: design.name, seed: system.spec.seed, body: sphere.id, at, system,
    scene: { ...at(0n), look: { eye, fwd, up, fov: uprightDeg(design) } } };
}
