/** Scenes of the small world, at the widths of the best old pictures, and the camera that sees them. */
import { mat3ToQuat, type CameraState, type FlightFrames } from '../core/camera';
import { convert, convertVector, type Frame, type Vec3 } from '../core/frames';
import { livingScene } from '../photometric/body/living/scenes';
import type { BodyScene } from '../photometric/body/scene';
import type { ThingId } from './ladder';
import { LADDERS } from './ladder';
import { onSheet, smallFrameId, type SmallThing } from './thing';
import { ROOMS, type RoomId } from '../star-life/cell/rooms';
import { cellsRoom } from '../star-life/places';
import { cross, unit as one, type V3 as Place } from '../star-life/cell/shell';
import { poseAt, type SheetPose } from './way';

type V3 = readonly [number, number, number];
/** `field`: m across. `fov`: degrees from the picture's bottom to its top. `like`: the old picture. */
export interface SmallScene { id: string; name: string; thing: ThingId; field: number; fov: number; like: string; /** A room of cells, with the camera of its old picture. */ room?: RoomId }
export const SMALL_SCENES: readonly SmallScene[] = [
  { id: 'leaf-to-atom', name: 'Leaf to atom', thing: 'leaf', field: 0.115, fov: 30, like: 'ladder-leaf.png' },
  { id: 'pond-drop', name: 'Drop of pond water', thing: 'pond', field: 1.5e-3, fov: 30, like: 'pond.png' },
  // The lens of the old picture: 130 nm across at 264.8 nm, 1600 by 1100.
  { id: 'inside-a-cell', name: 'Inside a bacterium', thing: 'pond', field: 130e-9, fov: 2 * Math.atan(65 * 11 / 16 / 264.8) * 180 / Math.PI, like: 'crowd.png' },
  ...([['astrophage-cell', 'portrait', 'Astrophage cell', '05-cell-portrait.png'], ['astrophage-cells-four', 'four', 'Four Astrophage cells', '03-cell-bands.png'], ['astrophage-cell-dividing', 'two', 'Astrophage cell dividing', '06-cell-dividing.png'], ['astrophage-cell-burst', 'burst', 'Astrophage cell bursting', '07-cell-burst.png'], ['astrophage-cells', 'thousands', 'Among thousands of Astrophage cells', '08-cell-thousands.png'],
    ['quarry-inside', 'swarm', 'Inside the cloud that Astrophage quarries', '10-quarry-inside.png'], ['taumoeba', 'feeding', 'Taumoeba feeding on Astrophage', '14-hunter-feeding.png'], ['taumoeba-well', 'nitrogen-2', 'Taumoeba, 0.002 bar of nitrogen', '15-hunter-nitrogen.png'], ['taumoeba-ill', 'nitrogen-60', 'Taumoeba, 0.06 bar of nitrogen', '15-hunter-nitrogen.png'], ['taumoeba-dead', 'nitrogen-390', 'Taumoeba, 0.39 bar of nitrogen', '15-hunter-nitrogen.png']] as const).map(([id, room, name, like]): SmallScene => {
    // The old pictures' angle is told across.
    const R = ROOMS[room], half = Math.tan(R.fov * Math.PI / 360); return { id, name, thing: room === 'swarm' ? 'swarm' : 'cells', room, field: 2 * half * Math.abs(R.eye[1] - R.middle[1]) * R.unit, fov: 2 * Math.atan(half / R.shape) * 180 / Math.PI, like };
  }),
];
/** The camera of a room's old picture, on the sheet's axes: x, away from the star, toward the eye. */
function roomPose(id: RoomId): SheetPose {
  const { eye, at, middle, unit: m } = ROOMS[id], ahead = one(at.map((x, i) => x - eye[i]!)), right = one(cross(ahead, [0, 0, 1])), up = cross(right, ahead), on = (v: Place, k = 1): Place => [v[0] * k, v[2] * k, -v[1] * k];
  return { at: on(eye.map((x, i) => x - middle[i]!) as Place, m), rows: [on(right), on(up, -1), on(ahead, -1)] };
}
/** A place on the wet world 52 m over its sea, the sun 9 degrees up; on the ground's axes the sun stands along -x. The eye looks towards the sun and a little down: the leaf is lit from behind. */
const UP: V3 = [-0.1505, -0.962, -0.2277], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const FRONT: V3 = (() => { const u = unit(UP), s: V3 = [-1, 0, 0], along = s[0] * u[0], flat = unit([s[0] - along * u[0], -along * u[1], -along * u[2]]); return unit([u[0] * 0.07 - flat[0], u[1] * 0.07 - flat[1], u[2] * 0.07 - flat[2]]); })();
/** Height of the leaf over the land, m: that of shoots at the rim of its oak (branch.ts); a drop lies on a glass at hand. */
export const LEAF_HIGH_M = 7.7;
export const thingAt = (id: ThingId): SmallThing => ({ id, on: 'world', up: UP, aboveM: id === 'leaf' ? LEAF_HIGH_M : 1.6, front: FRONT, top: UP });
/** The world stands still in its star's light, so that the hour is that of the picture on any date. No clouds: the sun is low. */
export function smallScene(s: SmallScene): BodyScene {
  if (s.room) return cellsRoom(s.id, s.room);
  const scene = livingScene('wet', { clouds: 'off' }), world = scene.spheres.find(b => b.id === 'world')!;
  world.spin = { pole: world.spin!.pole, periodS: 1e14 };
  return { ...scene, frame: { ...scene.frame, id: s.id }, small: [thingAt(s.thing)] };
}
/** What the list calls it. */
export const smallKind = (s: SmallScene): string => ({ leaf: 'Leaf', pond: 'Water', cells: 'Star life', swarm: 'Star life' })[s.thing];
export const sceneOf = (id: unknown): SmallScene | undefined => SMALL_SCENES.find(s => s.id === id);

/** A thing's own frame among those a camera may enter. */
export const frameOf = (scene: BodyScene, frames: FlightFrames, thing: SmallThing): Frame => frames.known.find(f => f.id === smallFrameId(`${scene.frame.id}/${thing.on}/ground`, thing.id))!;
/** A pose on the sheet as a camera has it: its place kept in the thing's own frame, where no step is lost. */
export function cameraAt(p: SheetPose, frame: Frame, frames: FlightFrames): Pick<CameraState, 'mode' | 'flyPos' | 'place' | 'flyQuat'> {
  const at = { frame, cell: [0, 0, 0] as Vec3, offset: onSheet(p.at) }, flyPos = [...convert(at, frames.scene).offset] as Vec3, rows = p.rows.flatMap(r => { const v = convertVector(onSheet(r), frame, frames.scene), l = Math.hypot(...v); return v.map(x => x / l); });
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] as Vec3 }, flyQuat: mat3ToQuat(rows) };
}
/** Tangent of half the picture's width. The old pictures are 4 by 3 or wider: a narrower one shows as much from top to bottom. */
export const halfOf = (width: number, height: number, fov: number): number => Math.tan(fov * Math.PI / 360) * Math.max(width / height, 4 / 3);
export const viewOf = (s: SmallScene, width: number, height: number): SheetPose => s.room ? roomPose(s.room) : poseAt(LADDERS[s.thing], s.field, halfOf(width, height, s.fov));
/** The list's one entry that is a flight: from outside the galaxy to the leaf's last level. */
export const GALAXY_TO_ATOM = 'galaxy-to-atom';
