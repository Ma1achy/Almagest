import { each } from '../../../../core/math/geometry/components';
import { dot } from '../../../../core/math/vec';
import { commonFrame, convert, positionAt, sameFrame } from '../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { BodyScene, Sphere } from '../../../simulate/worlds/scene';
import { parsecM } from '../../../../core/physics/constants';
import { pulsarWebFromCompact } from '../../../../universe/systems/stars/pulsar-nebula';
import { gravityM } from '../../../../universe/systems/stars/feeding/hole-disc';
import { cameraFocalPx, cameraPlace, type CameraState } from '../flight/state';
import { viewAxes } from '../flight/view-axes';
import { shines, worldShare } from './share';

const isLit = ({ albedo }: Sphere) => albedo !== undefined;
const bodyRadiusM = ({ hole, radiusM }: Sphere) => hole ? Math.max(radiusM, hole.disc.outerRg * gravityM(hole.disc.massSun)) : radiusM;

export function bodiesFromEye(scene: BodyScene, camera: CameraState, frames: FlightFrames) {
  // source: e0d9805e3 src/engine/body/frame.ts, the metres of a system are too coarse close to a sphere
  const at = cameraPlace(camera, frames), home = sameFrame(commonFrame(at.frame, scene.frame), scene.frame) ? at.frame : scene.frame;
  const eye = convert(at, home).offset, axes = viewAxes(camera, frames, home);
  return scene.spheres.filter(sphere => isLit(sphere) || shines(sphere)).flatMap(sphere => {
    const centre = convert(positionAt(scene.frame, sphere.position), home).offset, way = each(i => (centre[i]! - eye[i]!) / 1e3), eyeKm = each(i => dot(axes[i]!, way)), { outflow, compact } = sphere, web = compact && pulsarWebFromCompact(compact, undefined, scene.time);
    const body = { eyeKm, radiusKm: bodyRadiusM(sphere) / 1e3, lit: isLit(sphere), flows: false };
    const reachM = outflow ? outflow.lengthUnit * outflow.unitM / 2 : web && web.radiusPc * parsecM;
    return reachM ? [body, { eyeKm, radiusKm: reachM / 1e3, lit: false, flows: true }] : [body];
  });
}

export const viewOf = (camera: CameraState) => {
  const focal = cameraFocalPx(camera);
  return { half: Math.atan(Math.hypot(camera.width, camera.height) / 2 / focal), high: 2 * Math.atan(camera.height / 2 / focal) };
};

export function worldFills(scene: BodyScene, camera: CameraState, frames: FlightFrames): boolean {
  const { half, high } = viewOf(camera);
  return worldShare(bodiesFromEye(scene, camera, frames).filter(body => body.lit), half, high) > 0;
}
