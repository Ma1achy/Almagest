/** The old pictures of buildings as worlds: a planet like the Earth, the land they levelled on it with all that stands there, and the sun where the picture had it. */
import { PC_PER_KM, childFrame, convertVector } from '../../../core/camera/frames';
import { inFrame, standing } from '../../../engine/level/stand';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../galaxy/catalogue/milky-way';
import { direction } from '../../../core/math/cube';
import type { V3 } from '../../../core/light/sunlight';
import { WORLDS, type Planet } from '../../../kinds/planet/living/record';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../../engine/worlds/scene';
import { sceneFrame } from '../../../universe/time/scene-frames';
import { WORKS, type WorkId } from './index';
import kept from './views.json';

/** What is kept of each picture, so that nothing is made to open it: the level its land lies at, the eye over that, and way, opening, sun, haze and warmth of the old record (tests/unit/makers/made/works/work-views.test.ts writes it). */
export interface WorkView { level: number; eye: number; to: readonly number[]; fov: number; size: readonly number[]; sun: readonly number[]; haze: number; /** Mist over the ground: loss a metre, up to which height, and in how many metres it thins (src/kinds/standing-mist). */ fog?: readonly number[]; warmth: number; shore: boolean }
export const WORK_VIEWS = kept as unknown as Readonly<Record<WorkId, WorkView>>;
/** Places of the wet world on the ground's cube: 160 m over the sea, and a shore a metre over it. */
export const LAND: [number, number, number] = [1, 0.531, 0.227], SHORE: [number, number, number] = [2, 0.431, -0.573], RADIUS_M = 6.371e6;
const RAD = Math.PI / 180;
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
export function workStage(view: WorkId, livingSphere: (p: Planet, id: string, at: V3, radiusM: number) => Sphere): BodyScene {
  const old = WORK_VIEWS[view]!, at: V3 = [AU_M, 0, 0], AT = old.shore ? SHORE : LAND;
  const world = livingSphere({ ...WORLDS.wet, warmth: old.warmth, haze: old.haze, clouds: 'off' }, 'world', at, RADIUS_M);
  world.land = { ...world.land!, close: true, place: { maker: view, at: AT, heading: 0, level: old.level } };
  const dir = galacticDirection(62, 21), k = 4.4 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: workId(view), kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [world] };
  // The sun, and the camera, stand where they stand over the place at this moment.
  const g = systemFrames(scene).solid[0]!, up = direction(...AT), turn = standing(up, 0), out = (v: readonly number[]): V3 => [...convertVector([...inFrame(turn, v as V3)] as V3, g.ground, frame)] as V3, foot = unit(convertVector([...up] as V3, g.ground, frame));
  const way = (az: number, el: number): V3 => out([Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)]).map(x => x) as V3, sun = unit(way(old.sun[0]!, old.sun[1]!));
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * RADIUS_M + sun[i]! * AU_M) as V3, radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world];
  const level = RADIUS_M + old.level + old.eye;
  scene.look = { eye: at.map((x, i) => x + foot[i]! * level) as V3, fwd: unit(way(old.to[0]!, old.to[1]!)), up: foot, fov: 360 / Math.PI * Math.atan(Math.tan(old.fov * RAD / 2) * old.size[1]! / old.size[0]!) };
  return scene;
}
export const workId = (view: WorkId): string => `work ${view}`;
export const workNamed = (id: unknown): WorkId | null => WORKS.find(v => id === workId(v)) ?? null;
/** Names for the list of what can be opened (src/ui/search/listed.ts). All open by `work ` and their own name. */
export const WORK_LIST: readonly (readonly [view: WorkId, title: string])[] = [
  ['b-cottage', 'Thatched cottage'], ['b-farm', 'Farm'], ['b-castle', 'Castle'], ['b-church', 'Parish church'], ['b-mill', 'Windmill'], ['b-lane', 'Village lane'], ['b-bridge', 'Stone bridge'], ['b-light', 'Lighthouse'], ['b-court', 'Courtyard house'], ['b-mudtower', 'Mud-brick towers'], ['b-pyramid', 'Pyramid'], ['b-temple', 'Temple'],
  ['b-row', 'Street of houses'], ['b-tower', 'Glass tower'], ['b-warehouse', 'Warehouse'], ['b-stilt', 'Houses on stilts'], ['b-boat-sailing', 'Sailing boat'], ['b-boat-ferry', 'Ferry'], ['b-boat-wreck', 'Boat wreck'], ['b-abbey-0', 'Abbey'], ['b-abbey-100', 'Abbey after 100 years'], ['b-abbey-1000', 'Abbey after 1000 years'],
  ['t-air1300', 'Harbour town in 1300'], ['t-air1900', 'Harbour town in 1900'], ['t-city', 'City by the bay'], ['t-street', 'Street in the city'], ['t-light', 'Lighthouse of the bay'], ['t-fish', 'Fishing village'], ['t-canal', 'Canal of the city'], ['t-rail', 'Railway into the city'], ['t-steps', 'Rice steps in wet hills'], ['t-stream', 'Stream with its mills'], ['t-dry', 'Town in a dry valley'], ['t-lane', 'Lane between fields'],
  ['a-village', 'Village street'], ['a-canal', 'Canal street'], ['a-boulevard', 'Boulevard'], ['a-medina', 'Walled town lane'], ['a-windtowers', 'Street of wind towers'], ['a-lattice', 'Street of lattice fronts'], ['a-shophouses', 'Shophouses'], ['a-snowtown', 'Town in snow'],
  ['b-slate', 'House of slate'], ['b-framehouse', 'Timber-framed house'], ['b-snow', 'House in the snow'], ['b-flats', 'Blocks of flats'], ['b-boat-rowing', 'Rowing boat'], ['b-boat-fishing', 'Fishing boat'], ['b-boat-barge', 'Barge'], ['b-boat-freighter', 'Freighter'], ['b-boat-moored', 'Moored boats'], ['b-abbey-20', 'Abbey after 20 years'], ['b-abbey-300', 'Abbey after 300 years'], ['a-firegables', 'Street of fire gables'], ['a-delta', 'Street in a delta'], ['a-hillquarter', 'Hill quarter'], ['a-highlace', 'Street of high lace'], ['a-risen', 'Risen street'], ['a-aftersteel', 'Street after steel'],
];
