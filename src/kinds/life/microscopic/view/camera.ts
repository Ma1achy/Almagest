import { type SheetPose, poseAt } from '../way';
import { type Frame, type Vec3, convert, convertVector } from '../../../../core/physics/frames/coordinates';
import { type FlightFrames } from '../../../../core/physics/frames/flight';
import { type CameraState } from '../../../../engine/render/camera/flight/state';
import { cameraQuaternionFromRows } from '../../../../engine/render/camera/flight/orientation';
import { onSheet } from '../../../../makers/shared/small/thing';
import type { SmallScene } from './scene-list';
import { LADDERS } from '../../../../makers/shared/small/ladder';

export function cameraAt(p: SheetPose, frame: Frame, frames: FlightFrames): Pick<CameraState, 'mode' | 'flyPos' | 'place' | 'flyQuat'> {
  const at = { frame, cell: [0, 0, 0] as Vec3, offset: onSheet(p.at) }, flyPos = [...convert(at, frames.scene).offset] as Vec3, rows = p.rows.flatMap(r => { const v = convertVector(onSheet(r), frame, frames.scene), l = Math.hypot(...v); return v.map(x => x / l); });
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] as Vec3 }, flyQuat: cameraQuaternionFromRows(rows) };
}
export const halfOf = (width: number, height: number, fov: number): number => Math.tan(fov * Math.PI / 360) * Math.max(width / height, 4 / 3);
export const viewOf = (s: SmallScene, width: number, height: number): SheetPose => poseAt(LADDERS[s.thing], s.field, halfOf(width, height, s.fov));
