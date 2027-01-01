import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { BodyScene, Sphere } from '../../simulate/worlds/scene';
import { FramesNow } from '../camera/flight/frames-now';
import { cameraFocalPx, type CameraState } from '../camera/flight/state';

// source: ESTIMATE, under this a body is a point of light and needs no program of its own
const LEAST_RADIUS_PX = 1.5;

export function bodiesInSight(scene: BodyScene | null | undefined, camera: CameraState, frames: FlightFrames): readonly Sphere[] {
  const eye = scene && new FramesNow(camera, frames, scene.time).in(scene.frame.id)?.eye;
  if (!eye) return [];
  const focalPx = cameraFocalPx(camera);
  return scene.spheres.filter(({ position, radiusM, ring }) => Math.max(radiusM, ring?.outer ?? 0) * focalPx >= LEAST_RADIUS_PX * Math.hypot(...position.map((x, i) => x - eye[i]!)));
}
