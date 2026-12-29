/** Systems of one star, one living planet and a moon, to look at. The planets are the records of record.ts; cloud/port-systems places such planets round any star. */
import { PC_PER_KM, childFrame } from '../../../core/frames';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../milky-way';
import { sceneFrame } from '../../scene/frames';
import { AU_M, SUN_RADIUS_M, twoSuns, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { PICTURED, madeStage } from '../../../made/stage';
import { workNamed, workStage } from '../../../made/works/stage';
import { LAND_VIEWS, landScene } from '../land/views';
import type { MadeKind } from '../land/made';
import { airOf, landOf, WORLDS, type Planet, type WorldName } from './record';

/** The sphere of a planet: its ground and air follow from the record. */
export function livingSphere(p: Planet, id: string, position: V3, radiusM: number): Sphere {
  const land = landOf(p), air = airOf(p);
  return { id, position, radiusM, temperatureK: 0, albedo: p.giant ? 0.45 : 0.3, gravity: p.gravity, planet: p, spin: { pole: [-Math.sin(p.tilt) * Math.sin(p.lean ?? 0), Math.sin(p.tilt) * Math.cos(p.lean ?? 0), Math.cos(p.tilt)], periodS: p.day }, ...(land ? { land } : {}), ...(air ? { air } : {}), ...(p.giant ? { inertia: 20000 } : {}) };
}
const SIZES: Record<WorldName, { radiusM: number; au: number }> = { wet: { radiusM: 6.2e6, au: 1 }, dry: { radiusM: 3.39e6, au: 1.5 }, thick: { radiusM: 7.4e6, au: 0.9 }, giant: { radiusM: 6.1e7, au: 4.6 } };
export const WORLD_NAMES = Object.keys(WORLDS) as WorldName[];

export function livingScene(name: WorldName, change: Partial<Planet> = {}): BodyScene {
  const pc = 3.2, dir = galacticDirection(40, 12), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), size = SIZES[name], at: V3 = [size.au * AU_M, 0, 0], world = livingSphere({ ...WORLDS[name], ...change }, 'world', at, size.radiusM);
  if (name === 'giant') world.ring = { inner: 1.25 * size.radiusM, outer: 2.27 * size.radiusM, depth: 1.1, ice: 0.93, seed: 5, kelvin: 95 };
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: `${name}-world`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  return { frame, detailed: 1, time: 0n, spheres: [
    { id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world,
    { id: 'moon', position: [at[0] - 0.6 * 60 * size.radiusM, 0.8 * 60 * size.radiusM, 0.05 * 60 * size.radiusM], radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12, spin: { pole: [0, 0, 1], periodS: 2.36e6 } },
  ] };
}

/** Star systems that the scene list holds, by the id of their frame; what a link or a picture names comes back by it. */
/** Made worlds that a visitor finds in the list: those whose picture was judged beside the old one. The rest open by name only (systemOf). `first-earth` waits for its clouds and its sea. */
const LISTED: readonly MadeKind[] = ['mars', 'moon', 'ice', 'lava'];
export const SYSTEMS: readonly { id: string; name: string; make: () => BodyScene }[] = [
  { id: 'two-suns', name: 'Two suns', make: twoSuns },
  { id: 'wet-world', name: 'Wet world', make: () => livingScene('wet') }, { id: 'dry-world', name: 'Dry world', make: () => livingScene('dry') },
  { id: 'thick-world', name: 'Thick air', make: () => livingScene('thick') }, { id: 'giant-world', name: 'Ringed giant', make: () => livingScene('giant') },
  // The first view of each made world in LISTED; the others go by their ids.
  ...LAND_VIEWS.filter((v, n) => LISTED.includes(v.made) && LAND_VIEWS.findIndex(x => x.made === v.made) === n).map(v => ({ id: v.id, name: v.name, make: () => landScene(v) })),
];
function made(name: string): BodyScene { return madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM)); }
/** Places of made things that open by name: `made ` a picture, `work ` a building or street. None stands in the list before its picture is judged. */
const named = (id: unknown): BodyScene | null => typeof id === 'string' && id.startsWith('made ') && PICTURED(id.slice(5)) ? made(id.slice(5)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null;
export const systemOf = (id: unknown): BodyScene | null => SYSTEMS.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id)) ?? named(id);
