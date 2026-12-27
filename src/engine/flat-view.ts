import { cameraFocalPx, cameraFrame, cameraPlace, cameraRotationMatrix, type CameraState, type FlightFrames } from '../core/camera';
import { convert, PC_PER_KM } from '../core/frames';
import { viewAxes } from '../core/view-axes';
import { FlatRows } from './flat-rows';
import type { FlatSpace } from './flat-scene';
import { GROW_S } from './growth';

// source: nearest requested depth, one millimetre, reversed infinite projection
export const NEAR_M = 1e-3;

export class FlatView {
  readonly rows = new FlatRows(24, 1);
  nowS = 0;
  private row = new Float32Array(24);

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
    for (let n = 0; n < Math.max(spaces.length, 1); n++) {
      const space = spaces[n];
      let frame = space?.frame ?? frames.scene;
      const local = frame.id === frames.scene.id;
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
