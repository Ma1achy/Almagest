/** A thing of the small world as the interface has it: where the eye is on its way inward, what is told of the picture, and how one goes on. */
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, type CameraState, type FlightFrames } from '../core/camera';
import { convert, convertVector, type Frame } from '../core/frames';
import type { BodyScene } from '../photometric/body/scene';
import { ROOMS } from '../star-life/cell/rooms';
import { EYES } from '../small/eyes';
import { LADDERS, aimAt, words, type Ladder } from '../small/ladder';
import { frameOf } from '../small/scenes';
import { onSheet, type SmallThing } from '../small/thing';
import { wayOff, type SheetPose } from '../small/way';
import { turned, unit, type Rows, type V3 } from './travel';

/** Within this many metres the thing is what one is at. */
const NEAR_M = 2;
export interface SmallNow { thing: SmallThing; ladder: Ladder; frame: Frame; pose: SheetPose; /** m across the picture at the sheet. */ field: number; /** Where the middle of the picture lies on it. */ at: [number, number]; half: number }
export function smallNow(scene: BodyScene | null, camera: CameraState, frames: FlightFrames, within = NEAR_M): SmallNow | null {
  for (const thing of scene?.small ?? []) {
    const frame = frameOf(scene!, frames, thing); if (!frame) continue;
    const eye = onSheet(convert(cameraPlace(camera, frames), frame).offset); if (Math.hypot(...eye) > Math.max(within, LADDERS[thing.id].most ?? 0)) continue;
    const r = cameraRotationMatrix(camera), rows = [0, 3, 6].map(k => unit(onSheet(convertVector([r[k]!, r[k + 1]!, r[k + 2]!], frames.scene, frame)))) as Rows, half = camera.width / 2 / cameraFocalPx(camera), back = rows[2], far = Math.abs(back[2]) > 1e-3 ? eye[2] / back[2] : eye[2];
    return { thing, ladder: LADDERS[thing.id], frame, pose: { at: eye, rows }, field: 2 * half * Math.abs(far), at: [eye[0] - back[0] * far, eye[1] - back[1] * far], half };
  }
  return null;
}
/** What every old picture said of itself: the instrument, what is seen, and nothing it does not have. */
export function told(n: SmallNow): { eye: string; what: string } { const w = words(n.ladder, n.field); return { eye: w.eyes.map(e => EYES[e].label).join(' > ') || EYES.camera.label, what: n.thing.room ? ROOMS[n.thing.room].says : w.what }; }
const WIDEST = 0.6;
/** The next pose: turned about the middle of the picture, `zoom` under 1 nearer, the middle moved by shares of the picture. It keeps to the way: what lies off its middle now lies as many pictures off it then. */
export function moved(n: SmallNow, yaw: number, pitch: number, zoom: number, right = 0, down = 0): SheetPose {
  const { ladder: l, pose } = n, field = Math.min(l.most ?? WIDEST, Math.max(l.least, n.field * zoom)), a = aimAt(l, n.field), b = aimAt(l, field), go = (v: V3) => turned(turned(turned(turned(v, pose.rows[1], yaw), pose.rows[0], pitch), [0, 0, 1], b.turn - a.turn), pose.rows[0], b.lean - a.lean);
  let rows = pose.rows.map(r => unit(go(r))) as Rows;
  // Never behind the sheet, nor along it.
  if (rows[2][2] < 0.2) rows = pose.rows;
  const off = [0, 1].map(i => (n.at[i]! - (i ? a.y : a.x)) / n.field + right * rows[0][i]! + down * rows[1][i]!), far = wayOff(field, n.half);
  return { at: [b.x + off[0]! * field + rows[2][0] * far, b.y + off[1]! * field + rows[2][1] * far, rows[2][2] * far], rows };
}
export const rowsIn = (p: SheetPose, frame: Frame, frames: FlightFrames): Rows => p.rows.map(r => unit([...convertVector(onSheet(r), frame, frames.scene)] as V3)) as Rows;
