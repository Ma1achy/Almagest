/**
 * Places on the ground of a turning sphere, for the graphics card (kinds/planet/land/ground/pass.wgsl): they are given from an origin near the
 * camera, on the ground's axes, in metres. Both that and the way from the eye to the origin are short near the ground, so
 * single precision holds a small part of a pixel at any height.
 */
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera/state';
import { convert } from '../../core/camera/frames';
import { viewAxes } from '../../core/camera/view-axes';
import type { V3 } from '../../core/light/sunlight';

export interface Ground {
  /** On the ground's axes, metres from the centre of the sphere. */
  origin: V3;
  /** Rows of the turn from ground to view axes; the fourth numbers are the origin from the eye, metres. */
  view: Float32Array;
}

/** `id`: the sphere's frame. The origin keeps to a lattice as wide as the camera is high, so it changes once in a while only. */
export function groundView(camera: CameraState, frames: FlightFrames, id: string): Ground {
  const solid = frames.solid!.find(s => s.frame.id === id)!, eye = convert(cameraPlace(camera, frames), solid.ground).offset;
  const l = Math.hypot(...eye), step = 2 ** Math.ceil(Math.log2(Math.max(l - solid.radius, 0.25)));
  const origin = eye.map(x => Math.round(x / l * solid.radius / step) * step) as V3, view = new Float32Array(12);
  viewAxes(camera, frames, solid.ground).forEach((a, k) =>
    view.set([...a, a.reduce((sum, x, i) => sum + x * (origin[i]! - eye[i]!), 0)], 4 * k));
  return { origin, view };
}
