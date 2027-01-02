import { cameraFocalPx, cameraFrame, cameraPlace, cameraRotationMatrix, type CameraState } from '../camera/flight/state';
import { type FlightFrames } from '../../../core/physics/frames/flight';
import { convert, PC_PER_KM, type Vec3 } from '../../../core/physics/frames/coordinates';
import { viewAxes } from '../camera/flight/view-axes';
import { FlatRows } from './rows';
import type { FlatSpace } from './scene';
import { GROW_S } from '../../run/level/growth';

// source: nearest requested depth, one millimetre, reversed infinite projection
export const NEAR_M = 1e-3;

// source: makers/cosmos/galaxy/subsystems/stars/camera-starfield.ts, outer disc in galaxy frame units
export const STELLAR_RADIUS = 4.4;
// source: OURS, from three discs away a galaxy is one of many
const CLEAR = 3 * STELLAR_RADIUS;
export function inGalaxy(camera: CameraState, frames: FlightFrames) {
  if (frames.scene.kind !== 'galaxy') return 0;
  const out = Math.hypot(...convert(cameraPlace(camera, frames), frames.scene).offset), share = Math.min(1, Math.max(0, (CLEAR - out) / (CLEAR - STELLAR_RADIUS)));
  return share * share * (3 - 2 * share);
}

export class FlatView {
  readonly rows = new FlatRows(24, 1);
  nowS = 0;
  allFar = false;
  private row = new Float32Array(24);

  eye(frame: number) {
    const j = frame * this.rows.stride, v = this.rows.floats;
    return [0, 1, 2].map(k => v[j + k]! + v[j + 4 + k]! + v[j + 19]! * v[j + 16 + k]!) as Vec3;
  }

  update(camera: CameraState, frames: FlightFrames, spaces: readonly FlatSpace[]) {
    const rows = this.rows, f = this.row, focalPx = cameraFocalPx(camera);
    const scene = cameraFrame(camera), rotation = cameraRotationMatrix(camera);
    let eye: ReturnType<typeof cameraPlace> | undefined;
    rows.clear();
    f[3] = 2 / camera.width;
    f[7] = -2 / camera.height;
    f[11] = focalPx;
    f[20] = this.nowS;
    f[21] = GROW_S;
    f[22] = this.allFar ? 0 : inGalaxy(camera, frames);
    for (let n = 0; n < Math.max(spaces.length, 1); n++) {
      const space = spaces[n];
      let frame = space?.frame ?? frames.scene;
      // source: cameraFrame tells the eye from the scene's own middle, so a space that lies in another cell of the same frame is not the scene's
      const local = frame.id === frames.scene.id && !space?.cell.some(x => x);
      if (!local) for (const known of frames.known) if (known.id === frame.id) { frame = known; break; }
      const place = local ? null : convert(eye ??= cameraPlace(camera, frames), frame);
      const axes = local ? null : viewAxes(camera, frames, frame);
      for (let i = 0; i < 3; i++) {
        const x = place ? (place.cell[i]! - space!.cell[i]!) * frame.cellSize + place.offset[i]! : scene.origin[i]!;
        f[i] = x;
        f[4 + i] = x - f[i]!;
        for (let j = 0; j < 3; j++) f[8 + i * 4 + j] = axes ? axes[i]![j]! : rotation[i * 3 + j]!;
      }
      f[15] = frame.unitPc * 1000 / PC_PER_KM;
      f[19] = local ? scene.shift : 0;
      const at = rows.next();
      for (let k = 0; k < f.length; k++) {
        if (rows.floats[at + k] === f[k]) continue;
        rows.floats.set(f, at);
        rows.dirty(at);
        break;
      }
    }
  }
}
