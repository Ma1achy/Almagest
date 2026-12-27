import type { CameraState, FlightFrames } from '../../core/camera/state';
import { cameraFocalPx } from '../../core/camera/state';
import type { Vec3 } from '../../core/camera/frames';
import { FramesNow } from '../../engine/things/items';
import { SCREEN, type FlatPoint, type FlatScene } from '../../engine/debug-picture/scene';
import type { Moment } from '../../universe/time/clock';

// source: a mark's width and half as much again
const REACH_PX = 12;

/** The value of the drawn sample nearest to the pointer, written beside it. */
export class FieldPointer {
  private near = REACH_PX;
  private text = '';
  private readonly now: FramesNow;
  private readonly focalPx: number;

  constructor(private readonly camera: CameraState, frames: FlightFrames, time: Moment, private readonly at?: readonly [number, number]) {
    this.now = new FramesNow(camera, frames, time);
    this.focalPx = cameraFocalPx(camera);
  }

  /** The point of a ball of this radius that is nearest to the eye: what stands there is not hidden by the ball. */
  front(out: FlatScene, frame: number, centre: FlatPoint, radiusM: number): Vec3 {
    const here = this.now.in(out.spaces[frame]!.frame.id), d = centre.map((x, i) => (here?.eye[i] ?? x) - x) as Vec3;
    const far = Math.hypot(...d), step = far > 0 ? Math.min(1.02 * radiusM / here!.metres, far / 2) / far : 0;
    return centre.map((x, i) => x + d[i]! * step) as Vec3;
  }

  see(out: FlatScene, frame: number, p: FlatPoint, text: () => string) {
    if (!this.at) return;
    const here = this.now.in(out.spaces[frame]!.frame.id);
    if (!here) return;
    const d = p.map((x, i) => x - here.eye[i]!) as Vec3;
    const [x, y, z] = here.axes.map(axis => axis[0] * d[0] + axis[1] * d[1] + axis[2] * d[2]) as Vec3;
    if (!(z < 0)) return;
    const off = Math.hypot(this.camera.width / 2 - this.focalPx * x / z - this.at[0], this.camera.height / 2 - this.focalPx * y / z - this.at[1]);
    if (off >= this.near) return;
    this.near = off;
    this.text = text();
  }

  draw(out: FlatScene) {
    if (!this.at || !this.text) return;
    out.text(SCREEN, [this.at[0], this.at[1], 0], this.text, 0xffffffff, 12, 12);
  }
}
