import { cameraFocalPx, cameraPlace, cameraRotationMatrix, type CameraState } from '../engine/render/camera/flight/state';
import { type FlightFrames } from '../core/physics/frames/flight';
import { convert, convertVector, type Frame } from '../core/physics/frames/coordinates';
import type { BodyScene } from '../engine/simulate/worlds/scene';
import { EYES } from '../makers/built/made/small/eyes';
import { ladderOf, aimAt, words, type Ladder } from '../makers/built/made/small/ladder';
import { frameOf } from '../kinds/life/microscopic/view/scene-frame';
import { onSheet, type SmallThing } from '../makers/built/made/small/thing';
import { wayOff, type SheetPose } from '../kinds/life/microscopic/way';
import { turned, unit, type Rows, type Vector3 } from './flight/travel';

const NEAR_M = 2;
export interface SmallNow { thing: SmallThing; ladder: Ladder; frame: Frame; pose: SheetPose;   field: number;   at: [number, number]; half: number }
export function smallNow(scene: BodyScene | null, camera: CameraState, frames: FlightFrames, within = NEAR_M): SmallNow | null {
  for (const thing of scene?.small ?? []) {
    const frame = frameOf(scene!, frames, thing); if (!frame) continue;
    const eye = onSheet(convert(cameraPlace(camera, frames), frame).offset); if (Math.hypot(...eye) > within) continue;
    const r = cameraRotationMatrix(camera), rows = [0, 3, 6].map(k => unit(onSheet(convertVector([r[k]!, r[k + 1]!, r[k + 2]!], frames.scene, frame)))) as Rows, half = camera.width / 2 / cameraFocalPx(camera), back = rows[2], far = Math.abs(back[2]) > 1e-3 ? eye[2] / back[2] : eye[2];
    return { thing, ladder: ladderOf(thing), frame, pose: { at: eye, rows }, field: 2 * half * Math.abs(far), at: [eye[0] - back[0] * far, eye[1] - back[1] * far], half };
  }
  return null;
}
export function told(n: SmallNow): { eye: string; what: string } { const w = words(n.ladder, n.field); return { eye: w.eyes.map(e => EYES[e].label).join(' > ') || EYES.camera.label, what: w.what }; }
const WIDEST = 0.6;
export function moved(n: SmallNow, yaw: number, pitch: number, zoom: number, right = 0, down = 0): SheetPose {
  const { ladder: l, pose } = n, field = Math.min(WIDEST, Math.max(l.least, n.field * zoom)), a = aimAt(l, n.field), b = aimAt(l, field), go = (v: Vector3) => turned(turned(turned(turned(v, pose.rows[1], yaw), pose.rows[0], pitch), [0, 0, 1], b.turn - a.turn), pose.rows[0], b.lean - a.lean);
  let rows = pose.rows.map(r => unit(go(r))) as Rows;
  if (rows[2][2] < 0.2) rows = pose.rows;
  const off = [0, 1].map(i => (n.at[i]! - (i ? a.y : a.x)) / n.field + right * rows[0][i]! + down * rows[1][i]!), far = wayOff(field, n.half);
  return { at: [b.x + off[0]! * field + rows[2][0] * far, b.y + off[1]! * field + rows[2][1] * far, rows[2][2] * far], rows };
}
