import { cameraEye, cameraFocalPx, cameraRotationMatrix, cameraViewKey, type CameraState } from '../../rosse-core/camera';

/** Fastest change of a developed look's white, black and stretch while the camera moves, in stops per second. */
export const EASE_RATE = 2;
/** Seconds after the last move by which every level has reached the frame's own reading. */
export const EASE_SETTLE = .8;

/**
 * How far the display levels may move this frame, in stops. Flying past a
 * bright cloud then changes the picture gradually. Anything but a camera
 * move, and any cut, takes the frame's own reading at once, and a camera at
 * rest always ends on it, so a still never depends on the flight before it.
 */
export class ExposureEase {
  /** The levels may still differ from the frame's own reading. */
  settling = false;
  private scene = '';
  private view = '';
  private camera?: CameraState;
  private last = 0;
  private moved = -Infinity;

  /** Stops allowed at `now` (seconds). Infinity takes the reading as it is. */
  step(now: number, scene: string, camera: CameraState, still = false): number {
    const view = cameraViewKey(camera), jump = still || scene !== this.scene || !this.camera || cut(this.camera, camera);
    const dt = Math.min(Math.max(now-this.last, 0), .1), changed = view !== this.view;
    this.scene = scene;
    this.last = now;
    if (changed) { this.view = view; this.camera = structuredClone(camera); }
    if (jump) this.moved = -Infinity;
    else if (changed) this.moved = now;
    const rest = now-this.moved;
    this.settling = rest < EASE_SETTLE;
    // At rest the limit opens up, so the last of a change never drags on.
    return this.settling ? EASE_RATE*dt*(1+(rest/.25)**2) : Infinity;
  }
}

/** A new viewpoint, not the next point of a movement. */
function cut(a: CameraState, b: CameraState): boolean {
  const r = cameraRotationMatrix(a), s = cameraRotationMatrix(b), p = cameraEye(a), q = cameraEye(b);
  const dot = r[6]!*s[6]!+r[7]!*s[7]!+r[8]!*s[8]!, size = Math.hypot(r[6]!, r[7]!, r[8]!)*Math.hypot(s[6]!, s[7]!, s[8]!);
  const jump = Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]);
  return a.width !== b.width || a.height !== b.height || dot < .8*size ||
    jump > .5*Math.max(Math.hypot(...p), .5) || Math.abs(Math.log(cameraFocalPx(a)/cameraFocalPx(b))) > .5;
}
