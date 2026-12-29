/** Scenes of the small world, at the widths of the best old pictures, and the camera that sees them. */
import { mat3ToQuat, type CameraState, type FlightFrames } from '../core/camera';
import { convert, convertVector, type Frame, type Vec3 } from '../core/frames';
import { livingScene } from '../photometric/body/living/scenes';
import type { BodyScene } from '../photometric/body/scene';
import type { ThingId } from './ladder';
import { KILN_AT, LADDERS } from './ladder';
import { onSheet, sandAt, smallFrameId, type SmallThing } from './thing';
import { poseAt, type SheetPose } from './way';

type V3 = readonly [number, number, number];
/** `field`: m across. `fov`: degrees from the picture's bottom to its top. `like`: the old picture. */
export interface SmallScene { id: string; name: string; thing: ThingId; field: number; fov: number; like: string }
export const SMALL_SCENES: readonly SmallScene[] = [
  { id: 'leaf-to-atom', name: 'Leaf to atom', thing: 'leaf', field: 0.115, fov: 30, like: 'ladder-leaf.png' },
  { id: 'pond-drop', name: 'Drop of pond water', thing: 'pond', field: 1.5e-3, fov: 30, like: 'pond.png' },
  { id: 'sea-to-proton', name: 'Sea to proton', thing: 'sea', field: 0.11, fov: 30, like: 'ladder-sea.png' },
  // Imagined life. The old eye stood 2.6 widths off (hide.cpp).
  { id: 'kiln-to-atom', name: 'Back of a Kiln', thing: 'kiln', field: KILN_AT.far.field * 1e-3, fov: 2 * Math.atan(0.375 / 2.6) * 180 / Math.PI, like: 'ladder-alien.png' },
  { id: 'kiln-glass', name: 'Glass of a Kiln', thing: 'smoke', field: KILN_AT.near * 1e-3, fov: 2 * Math.atan(0.375 / 2.6) * 180 / Math.PI, like: 'ladder-alien.png' },
  // The eye of the old stills: 2.2 widths off (sand.cpp).
  { id: 'sand-to-atom', name: 'Sand to atom', thing: 'sand', field: 0.11, fov: 2 * Math.atan(0.375 / 2.2) * 180 / Math.PI, like: 'quartz.png' },
  // The lens of the old picture: 130 nm across at 264.8 nm, 1600 by 1100.
  { id: 'inside-a-cell', name: 'Inside a bacterium', thing: 'pond', field: 130e-9, fov: 2 * Math.atan(65 * 11 / 16 / 264.8) * 180 / Math.PI, like: 'crowd.png' },
];
/** A place on the wet world 52 m over its sea, the sun 9 degrees up; on the ground's axes the sun stands along -x. The eye looks towards the sun and a little down: the leaf is lit from behind. */
const UP: V3 = [-0.1505, -0.962, -0.2277], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const FRONT: V3 = (() => { const u = unit(UP), s: V3 = [-1, 0, 0], along = s[0] * u[0], flat = unit([s[0] - along * u[0], -along * u[1], -along * u[2]]); return unit([u[0] * 0.07 - flat[0], u[1] * 0.07 - flat[1], u[2] * 0.07 - flat[2]]); })();
/** Height of the leaf over the land, m: that of shoots at the rim of its oak (branch.ts); a drop lies on a glass at hand. */
export const LEAF_HIGH_M = 7.7;
export const thingAt = (id: ThingId): SmallThing => id === 'sand' ? sandAt('world', UP) : ({ id, on: 'world', up: UP, aboveM: id === 'leaf' ? LEAF_HIGH_M : 1.6, front: FRONT, top: UP });
/** The world stands still in its star's light, so that the hour is that of the picture on any date. No clouds: the sun is low. */
export function smallScene(s: SmallScene): BodyScene {
  const scene = livingScene('wet', { clouds: 'off' }), world = scene.spheres.find(b => b.id === 'world')!;
  world.spin = { pole: world.spin!.pole, periodS: 1e14 };
  return { ...scene, frame: { ...scene.frame, id: s.id }, small: [thingAt(s.thing)] };
}
export const sceneOf = (id: unknown): SmallScene | undefined => SMALL_SCENES.find(s => s.id === id);

/** A thing's own frame among those a camera may enter. */
export const frameOf = (scene: BodyScene, frames: FlightFrames, thing: SmallThing): Frame => frames.known.find(f => f.id === smallFrameId(`${scene.frame.id}/${thing.on}/ground`, thing))!;
/** A pose on the sheet as a camera has it: its place kept in the thing's own frame, where no step is lost. */
export function cameraAt(p: SheetPose, frame: Frame, frames: FlightFrames): Pick<CameraState, 'mode' | 'flyPos' | 'place' | 'flyQuat'> {
  const at = { frame, cell: [0, 0, 0] as Vec3, offset: onSheet(p.at) }, flyPos = [...convert(at, frames.scene).offset] as Vec3, rows = p.rows.flatMap(r => { const v = convertVector(onSheet(r), frame, frames.scene), l = Math.hypot(...v); return v.map(x => x / l); });
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] as Vec3 }, flyQuat: mat3ToQuat(rows) };
}
/** Tangent of half the picture's width. The old pictures are 4 by 3 or wider: a narrower one shows as much from top to bottom. */
export const halfOf = (width: number, height: number, fov: number): number => Math.tan(fov * Math.PI / 360) * Math.max(width / height, 4 / 3);
export const viewOf = (s: SmallScene, width: number, height: number): SheetPose => poseAt(LADDERS[s.thing], s.field, halfOf(width, height, s.fov));
/** The list's one entry that is a flight: from outside the galaxy to the leaf's last level. */
export const GALAXY_TO_ATOM = 'galaxy-to-atom';
