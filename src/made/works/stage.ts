/** The old pictures of buildings as worlds: a planet like the Earth, the land they levelled on it with all that stands there, and the sun where the picture had it. */
import { PC_PER_KM, childFrame, convertVector } from '../../core/frames';
import { inFrame, standing } from '../../engine/stand';
import { broadAt } from '../../ground/makers';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../photometric/milky-way';
import { direction } from '../../photometric/body/land/cube';
import type { V3 } from '../../photometric/body/light';
import { WORLDS, type Planet } from '../../photometric/body/living/record';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../photometric/body/scene';
import { sceneFrame } from '../../photometric/scene/frames';
import { WORKS, recordOf, seaOf, type WorkId } from './index';

/** Of the old view where a record leaves it out (living-places/build.ts). */
const USUAL = { size: [1600, 1000], sun: [215, 40], haze: 0.12 } as const;
/** Places of the wet world on the ground's cube: 160 m over the sea, and a shore a metre over it. */
const LAND: [number, number, number] = [1, 0.531, 0.227], SHORE: [number, number, number] = [2, 0.431, -0.573], RADIUS_M = 6.371e6, RAD = Math.PI / 180;
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
export function workStage(view: WorkId, livingSphere: (p: Planet, id: string, at: V3, radiusM: number) => Sphere): BodyScene {
  const record = recordOf(view), eye = record.at, old = { ...USUAL, ...record.view } as { size: readonly number[]; sun: readonly number[]; haze: number }, at: V3 = [AU_M, 0, 0], AT = seaOf(view) === undefined ? LAND : SHORE;
  const world = livingSphere({ ...WORLDS.wet, warmth: 273.15 + record.ground.cause.T, haze: old.haze, clouds: 'off' }, 'world', at, RADIUS_M);
  world.land = { ...world.land!, close: true, place: { maker: view, at: AT, heading: 0 } };
  const dir = galacticDirection(62, 21), k = 4.4 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: workId(view), kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M }), scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [world] };
  // The sun, and the camera, stand where they stand over the place at this moment.
  const g = systemFrames(scene).solid[0]!, up = direction(...AT), turn = standing(up, 0), out = (v: readonly number[]): V3 => [...convertVector([...inFrame(turn, v as V3)] as V3, g.ground, frame)] as V3, foot = unit(convertVector([...up] as V3, g.ground, frame));
  const way = (az: number, el: number): V3 => out([Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)]).map(x => x) as V3, sun = unit(way(old.sun[0]!, old.sun[1]!));
  scene.spheres = [{ id: 'sun a', position: at.map((x, i) => x + foot[i]! * RADIUS_M + sun[i]! * AU_M) as V3, radiusM: SUN_RADIUS_M, temperatureK: 5772 }, world];
  const level = RADIUS_M + (g.height?.(up) ?? 0) - broadAt(view, [0, 0])[0]! + eye[2];
  scene.look = { eye: at.map((x, i) => x + foot[i]! * level) as V3, fwd: unit(way(record.to[0], record.to[1])), up: foot, fov: 360 / Math.PI * Math.atan(Math.tan((record.fov ?? 60) * RAD / 2) * old.size[1]! / old.size[0]!) };
  return scene;
}
export const workId = (view: WorkId): string => `work ${view}`;
export const workNamed = (id: unknown): WorkId | null => WORKS.find(v => id === workId(v)) ?? null;
/** Names some have for the list of scenes, where each stands once its picture is judged. All open by `work ` and their own name. */
export const WORK_LIST: readonly (readonly [view: WorkId, title: string])[] = [
  ['b-cottage', 'Thatched cottage'], ['b-farm', 'Farm'], ['b-castle', 'Castle'], ['b-church', 'Parish church'], ['b-mill', 'Windmill'], ['b-lane', 'Village lane'], ['b-bridge', 'Stone bridge'], ['b-light', 'Lighthouse'], ['b-court', 'Courtyard house'], ['b-mudtower', 'Mud-brick towers'], ['b-pyramid', 'Pyramid'], ['b-temple', 'Temple'],
  ['b-row', 'Street of houses'], ['b-tower', 'Glass tower'], ['b-warehouse', 'Warehouse'], ['b-stilt', 'Houses on stilts'], ['b-boat-sailing', 'Sailing boat'], ['b-boat-ferry', 'Ferry'], ['b-boat-wreck', 'Boat wreck'], ['b-abbey-0', 'Abbey'], ['b-abbey-100', 'Abbey after 100 years'], ['b-abbey-1000', 'Abbey after 1000 years'],
  ['a-village', 'Village street'], ['a-canal', 'Canal street'], ['a-boulevard', 'Boulevard'], ['a-medina', 'Walled town lane'], ['a-windtowers', 'Street of wind towers'], ['a-lattice', 'Street of lattice fronts'], ['a-shophouses', 'Shophouses'], ['a-snowtown', 'Town in snow'],
];
