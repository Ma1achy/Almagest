/** Systems of one star, one living planet and a moon, to look at. The planets are the records of record.ts; cloud/port-systems places such planets round any star. */
import { PC_PER_KM, childFrame } from '../../../core/frames';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../milky-way';
import { sceneFrame } from '../../scene/frames';
import { AU_M, SUN_RADIUS_M, twoSuns, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { PICTURED, madeStage } from '../../../made/stage';
import { workNamed, workStage } from '../../../made/works/stage';
import { LAND_VIEWS, landScene } from '../land/views';
import { OLD_SKIES, SKY_NAMES, skyOver } from '../many-suns';
import { airOf, landOf, WORLDS, type Planet, type WorldName } from './record';

/** The sphere of a planet: its ground and air follow from the record. */
export function livingSphere(p: Planet, id: string, position: V3, radiusM: number): Sphere {
  const land = landOf(p), air = airOf(p);
  return { id, position, radiusM, temperatureK: 0, albedo: p.giant ? 0.45 : 0.3, gravity: p.gravity, planet: p, spin: { pole: [-Math.sin(p.tilt) * Math.sin(p.lean ?? 0), Math.sin(p.tilt) * Math.cos(p.lean ?? 0), Math.cos(p.tilt)], periodS: p.day }, ...(land ? { land } : {}), ...(air ? { air } : {}), ...(p.giant ? { inertia: 20000 } : {}) };
}
const SIZES: Record<WorldName, { radiusM: number; au: number }> = { wet: { radiusM: 6.2e6, au: 1 }, dry: { radiusM: 3.39e6, au: 1.5 }, thick: { radiusM: 7.4e6, au: 0.9 }, giant: { radiusM: 6.0268e7, au: 9.58 } };
export const WORLD_NAMES = Object.keys(WORLDS) as WorldName[];

export function livingScene(name: WorldName, change: Partial<Planet> = {}): BodyScene {
  const pc = 3.2, dir = galacticDirection(40, 12), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), size = SIZES[name], at: V3 = [size.au * AU_M, 0, 0], world = livingSphere({ ...WORLDS[name], ...change }, 'world', at, size.radiusM);
  if (name === 'giant') world.ring = { inner: 1.236 * size.radiusM, outer: 2.27 * size.radiusM, depth: 1.1, ice: 0.93, seed: 7, kelvin: 90, like: 'saturn' };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `${name}-world`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  // As their first pictures were developed (graph/looks.ts OLD_FILMS).
  return { frame, detailed: 1, time: 0n, film: 'living-planet', spheres: [
    { id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world,
    { id: 'moon', position: [at[0] - 0.6 * 60 * size.radiusM, 0.8 * 60 * size.radiusM, 0.05 * 60 * size.radiusM], radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12, spin: { pole: [0, 0, 1], periodS: 2.36e6 } },
  ] };
}

/**
 * A thin crescent of the ringed giant, its rings a bright line across it and their shadow in bands on what is lit (cloud/cinematic-light, space.py `ring-crescent`; ringed-giants, views.py `ring_moon`). Directions there are
 * latitude and longitude on right-handed axes, lengths in the giant's radii; here the second axis is the other way round, so that right is right.
 */
export function ringCrescent(): BodyScene {
  const s = livingScene('giant', { tilt: 0, lean: 0 }), world = s.spheres.find(x => x.id === 'world')!, R = world.radiusM, RAD = Math.PI / 180, on = (la: number, lo: number): V3 => [Math.cos(la * RAD) * Math.cos(lo * RAD), -Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }, from = (p: V3): V3 => [world.position[0] + p[0] * R, world.position[1] + p[1] * R, world.position[2] + p[2] * R];
  const eye = on(4.5, -58).map(x => 7.6 * x) as unknown as V3, fwd = unit([0.12 - eye[0], -0.30 - eye[1], -0.05 - eye[2]]), right = unit(cross([0, 0, 1], fwd)), up = cross(fwd, right), a = -17 * RAD, sun = on(19, 78), far = Math.hypot(...world.position);
  const moon = (id: string, r: number, lon: number, size: number) => ({ id, position: from([r * Math.cos(lon * RAD), -r * Math.sin(lon * RAD), 0]), radiusM: size * R, temperatureK: 0, albedo: 0.7, reflects: [[0.45, 0.62], [0.55, 0.70], [0.64, 0.74], [0.8, 0.76]] as [number, number][] });
  return { ...s, frame: { ...s.frame, id: 'ring-crescent' }, film: 'cinematic-space', printed: { stops: -0.3 }, look: { eye: from(eye), fwd, up: unit(up.map((x, i) => x * Math.cos(a) - right[i]! * Math.sin(a)) as unknown as V3), fov: 2 / RAD * Math.atan(Math.tan(17 * RAD) * 0.625) },
    spheres: [{ ...s.spheres[0]!, position: from(sun.map(x => x * far / R) as unknown as V3) }, world, moon('moon a', 3.95, -28, 0.0042), moon('moon b', 3.08, 170, 0.0033)] };
}

/** Star systems made for a scene, by the id of their frame; what a link or a picture names comes back by it, as an old landform does (systemOf). What a visitor finds is in ui/listed.ts. */
export const SYSTEMS: readonly { id: string; name: string; make: () => BodyScene }[] = [
  { id: 'two-suns', name: 'Two suns', make: twoSuns },
  { id: 'wet-world', name: 'Wet world', make: () => livingScene('wet') }, { id: 'dry-world', name: 'Dry world', make: () => livingScene('dry') },
  { id: 'thick-world', name: 'Thick air', make: () => livingScene('thick') }, { id: 'giant-world', name: 'Ringed giant', make: () => livingScene('giant') },
  { id: 'ring-crescent', name: 'Crescent behind its rings', make: ringCrescent },
  ...(Object.keys(OLD_SKIES) as (keyof typeof OLD_SKIES)[]).map(k => ({ id: k, name: SKY_NAMES[k], make: () => skyOver(k, OLD_SKIES[k]) })),
];
function made(name: string): BodyScene { return madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM)); }
/** Places of made things that open by name: `made ` a picture, `work ` a building or street. None stands in the list before its picture is judged. */
const named = (id: unknown): BodyScene | null => typeof id === 'string' && id.startsWith('made ') && PICTURED(id.slice(5)) ? made(id.slice(5)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null;
export const systemOf = (id: unknown): BodyScene | null => SYSTEMS.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id)) ?? named(id);
