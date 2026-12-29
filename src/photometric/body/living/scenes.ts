/** Systems of one star, one living planet and a moon, to look at. The planets are the records of record.ts; cloud/port-systems places such planets round any star. */
import { PC_PER_KM, childFrame } from '../../../core/frames';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../milky-way';
import { sceneFrame } from '../../scene/frames';
import { AU_M, SUN_RADIUS_M, twoSuns, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { SATURN, TILTED, WARM } from '../rings/tilted';
import { PICTURED, madeStage } from '../../../made/stage';
import { workNamed, workStage } from '../../../made/works/stage';
import { LAND_VIEWS, landScene } from '../land/views';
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
  // Their pictures were made in `eye`.
  return { frame, detailed: 1, time: 0n, seenIn: 'eye', spheres: [
    { id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world,
    { id: 'moon', position: [at[0] - 0.6 * 60 * size.radiusM, 0.8 * 60 * size.radiusM, 0.05 * 60 * size.radiusM], radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12, spin: { pole: [0, 0, 1], periodS: 2.36e6 } },
  ] };
}

/** Giants with rings that no known one has: the scenes of ringrecord.py on cloud/rings-ice-2 and invented.py on cloud/ringed-giants, round the ringed giant and at their own distance from the star. */
const RINGED: Record<string, { name: string; au: number; planet?: Partial<Planet>; radiusM?: number; ring?: Sphere['ring']; tilted?: Sphere['tilted']; /** Its moon: place in radii, size in radii. */ moon?: readonly [V3, number] }> = {
  'two-ways': { name: 'Crossing rings', au: 9.58, tilted: { host: SATURN, rings: TILTED['two-ways'] } }, 'retro-warped': { name: 'Warped rings', au: .15, planet: { tilt: WARM.tilt * Math.PI / 180 }, tilted: { host: WARM, rings: TILTED['retro-warped'] } },
  'dense-cross': { name: 'Colliding rings', au: 9.58, tilted: { host: SATURN, rings: TILTED['dense-cross'], debris: 'cross' } }, 'young-debris': { name: 'A moon broken up', au: 9.58, tilted: { host: SATURN, rings: [], debris: 'young' } },
  // The moon keeps the gap at 855 radii open.
  'wide-rings': { name: 'Very wide rings', au: 5, planet: { warmth: 1400 }, radiusM: 7.1492e7, ring: { inner: 2.1 * 7.1492e7, outer: 1256 * 7.1492e7, depth: .4, ice: .5, seed: 3, kelvin: 120, like: 'wide' }, moon: [[855, .62, 0], 1.6] },
};
function ringedScene(id: string): BodyScene {
  const r = RINGED[id]!, scene = livingScene('giant', r.planet), { ring: _, ...world } = scene.spheres[1]!, R = r.radiusM ?? world.radiusM, at: V3 = [r.au * AU_M, 0, 0], p = world.spin!.pole, l = Math.hypot(p[0], p[1]), e: V3 = [-p[1] / l, p[0] / l, 0], n: V3 = [p[1] * e[2] - p[2] * e[1], p[2] * e[0] - p[0] * e[2], p[0] * e[1] - p[1] * e[0]];
  const planet: Sphere = { ...world, position: at, radiusM: R, ...(r.ring ? { ring: r.ring } : {}), ...(r.tilted ? { tilted: r.tilted } : {}) }, moon = scene.spheres[2]!, [[far, turn], size] = r.moon ?? [[0, 0, 0], 0];
  return { ...scene, frame: { ...scene.frame, id }, spheres: [scene.spheres[0]!, planet, size ? { ...moon, radiusM: size * R, position: [0, 1, 2].map(i => at[i]! + far * R * (Math.cos(turn) * e[i]! + Math.sin(turn) * n[i]!)) as V3 } : { ...moon, position: moon.position.map((x, i) => x - world.position[i]! + at[i]!) as V3 }] };
}
/** Star systems made for a scene, by the id of their frame; what a link or a picture names comes back by it, as an old landform does (systemOf). What a visitor finds is in ui/listed.ts. */
export const SYSTEMS: readonly { id: string; name: string; make: () => BodyScene }[] = [
  { id: 'two-suns', name: 'Two suns', make: twoSuns },
  { id: 'wet-world', name: 'Wet world', make: () => livingScene('wet') }, { id: 'dry-world', name: 'Dry world', make: () => livingScene('dry') },
  { id: 'thick-world', name: 'Thick air', make: () => livingScene('thick') }, { id: 'giant-world', name: 'Ringed giant', make: () => livingScene('giant') },
  ...Object.entries(RINGED).map(([id, r]) => ({ id, name: r.name, make: () => ringedScene(id) })),
];
function made(name: string): BodyScene { return madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM)); }
/** Places of made things that open by name: `made ` a picture, `work ` a building or street. None stands in the list before its picture is judged. */
const named = (id: unknown): BodyScene | null => typeof id === 'string' && id.startsWith('made ') && PICTURED(id.slice(5)) ? made(id.slice(5)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null;
export const systemOf = (id: unknown): BodyScene | null => SYSTEMS.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id)) ?? named(id);
