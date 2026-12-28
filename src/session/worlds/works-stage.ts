import { PC_PER_KM, childFrame, convertVector } from '../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../core/physics/frames/stand';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../makers/cosmos/galaxy/catalogue/milky-way';
import { direction } from '../../core/math/geometry/cube';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { WORLDS, type Planet } from '../../makers/land/planet-sites/living/record';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../engine/simulate/worlds/scene';
import { sceneFrame } from '../../universe/time/scene-frames';
import { WORKS, type WorkId } from '../../makers/built/towns/scenes/index';
import kept from '../../makers/built/towns/scenes/views.json';

export interface WorkView {
  level: number;
  eye: number;
  to: readonly number[];
  fov: number;
  size: readonly number[];
  sun: readonly number[];
  haze: number;
  fog?: readonly number[];
  warmth: number;
  shore: boolean;
}
export const WORK_VIEWS: Readonly<Record<WorkId, WorkView>> = kept;
export const LAND: [number, number, number] = [1, 0.531, 0.227], SHORE: [number, number, number] = [2, 0.431, -0.573], RADIUS_M = 6.371e6;
const RAD = Math.PI / 180;
const unit = (v: readonly number[]): Vector3 => { const l = Math.hypot(...v); return v.map(x => x / l) as Vector3; };
export function workStage(view: WorkId, livingSphere: (p: Planet, id: string, at: Vector3, radiusM: number) => Sphere): BodyScene {
  const old = WORK_VIEWS[view]!, at: Vector3 = [AU_M, 0, 0], AT = old.shore ? SHORE : LAND;
  const world = livingSphere({ ...WORLDS.wet, warmth: old.warmth, haze: old.haze, clouds: 'off' }, 'world', at, RADIUS_M);
  world.land = { ...world.land!, close: true, place: { maker: view, at: AT, heading: 0, level: old.level } };
  const dir = galacticDirection(62, 21), k = 4.4 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: workId(view), kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [world] };
  const g = systemFrames(scene).solid[0]!, up = direction(...AT), turn = standing(up, 0), out = (v: readonly number[]): Vector3 => [...convertVector([...inFrame(turn, v as Vector3)] as Vector3, g.ground, frame)] as Vector3, foot = unit(convertVector([...up] as Vector3, g.ground, frame));
  const way = (az: number, el: number): Vector3 => out([Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)]).map(x => x) as Vector3, sun = unit(way(old.sun[0]!, old.sun[1]!));
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * RADIUS_M + sun[i]! * AU_M) as Vector3, radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world];
  const level = RADIUS_M + old.level + old.eye;
  scene.look = { eye: at.map((x, i) => x + foot[i]! * level) as Vector3, fwd: unit(way(old.to[0]!, old.to[1]!)), up: foot, fov: 360 / Math.PI * Math.atan(Math.tan(old.fov * RAD / 2) * old.size[1]! / old.size[0]!) };
  return scene;
}
export const workId = (view: WorkId): string => `work ${view}`;
export const workNamed = (id: unknown): WorkId | null => WORKS.find(v => id === workId(v)) ?? null;
export const WORK_LIST: readonly (readonly [view: WorkId, title: string])[] = [
  ['b-cottage', 'Thatched cottage'], ['b-farm', 'Farm'], ['b-castle', 'Castle'], ['b-church', 'Parish church'], ['b-mill', 'Windmill'], ['b-lane', 'Village lane'], ['b-bridge', 'Stone bridge'], ['b-light', 'Lighthouse'], ['b-court', 'Courtyard house'], ['b-mudtower', 'Mud-brick towers'], ['b-pyramid', 'Pyramid'], ['b-temple', 'Temple'],
  ['b-row', 'Street of houses'], ['b-tower', 'Glass tower'], ['b-warehouse', 'Warehouse'], ['b-stilt', 'Houses on stilts'], ['b-boat-sailing', 'Sailing boat'], ['b-boat-ferry', 'Ferry'], ['b-boat-wreck', 'Boat wreck'], ['b-abbey-0', 'Abbey'], ['b-abbey-100', 'Abbey after 100 years'], ['b-abbey-1000', 'Abbey after 1000 years'],
  ['t-air1300', 'Harbour town in 1300'], ['t-air1900', 'Harbour town in 1900'], ['t-city', 'City by the bay'], ['t-street', 'Street in the city'], ['t-light', 'Lighthouse of the bay'], ['t-fish', 'Fishing village'], ['t-canal', 'Canal of the city'], ['t-rail', 'Railway into the city'], ['t-steps', 'Rice steps in wet hills'], ['t-stream', 'Stream with its mills'], ['t-dry', 'Town in a dry valley'], ['t-lane', 'Lane between fields'],
  ['a-village', 'Village street'], ['a-canal', 'Canal street'], ['a-boulevard', 'Boulevard'], ['a-medina', 'Walled town lane'], ['a-windtowers', 'Street of wind towers'], ['a-lattice', 'Street of lattice fronts'], ['a-shophouses', 'Shophouses'], ['a-snowtown', 'Town in snow'],
  ['b-slate', 'House of slate'], ['b-framehouse', 'Timber-framed house'], ['b-snow', 'House in the snow'], ['b-flats', 'Blocks of flats'], ['b-boat-rowing', 'Rowing boat'], ['b-boat-fishing', 'Fishing boat'], ['b-boat-barge', 'Barge'], ['b-boat-freighter', 'Freighter'], ['b-boat-moored', 'Moored boats'], ['b-abbey-20', 'Abbey after 20 years'], ['b-abbey-300', 'Abbey after 300 years'], ['a-firegables', 'Street of fire gables'], ['a-delta', 'Street in a delta'], ['a-hillquarter', 'Hill quarter'], ['a-highlace', 'Street of high lace'], ['a-risen', 'Risen street'], ['a-aftersteel', 'Street after steel'],
];
