import { add, dot, scale, unit, type Vector3 } from '../../../core/math/vec';
import { convert, convertVector, universeFrame } from '../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { parsecM, solarLuminosityW } from '../../../core/physics/constants';
import { irradianceWm2, luminosityW } from '../../../core/physics/light/stellar';
import { DARK, type PictureNow } from '../../run/level/picture-error';
import type { BodyScene } from '../../simulate/worlds/scene';
import { worldFills } from '../camera/meter/world-fills';
import { cameraPlace, type CameraState } from '../camera/flight/state';

// source: Freeman 1970, the middle of a disc at 21.65 B magnitudes a square arc second, 140 Suns a square parsec
export const DISC_WM2SR = 140 * solarLuminosityW / parsecM ** 2 / (4 * Math.PI);

export function pictureNow(scene: BodyScene | null, camera: CameraState, frames: FlightFrames): PictureNow {
  if (!scene) return DARK;
  const eye = convert(cameraPlace(camera, frames), scene.frame).offset, root = universeFrame();
  const towards = scene.spheres.map(sphere => ({ sphere, to: add(sphere.position, scale(eye, -1)) }));
  const worlds = towards.filter(({ sphere }) => sphere.albedo !== undefined);
  const solids = worlds.map(({ sphere, to }) => ({ way: unit(convertVector(to, scene.frame, root)), halfRad: Math.asin(Math.min(1, sphere.radiusM / Math.hypot(...to))) }));
  const nearest = worlds.reduce<typeof worlds[0] | undefined>((a, b) => a && Math.hypot(...a.to) - a.sphere.radiusM <= Math.hypot(...b.to) - b.sphere.radiusM ? a : b, undefined);
  if (!nearest || !worldFills(scene, camera, frames)) return { ...DARK, solids };
  const up: Vector3 = unit(scale(nearest.to, -1)), low = Math.hypot(...nearest.to) < 1.05 * nearest.sphere.radiusM;
  let whiteWm2Sr = 0;
  for (const { sphere, to } of towards) {
    if (sphere.albedo !== undefined || !(sphere.temperatureK > 0)) continue;
    // source: OURS, a world shows its lit side unless the eye stands over its night: down to the ground where the sun has set, farther off where a sixteenth of the disc or less is lit
    const lit = dot(up, unit(to)) <= (low ? 0 : -7 / 8) ? 0 : 1;
    // source: radiance of a white matte card square to the light, its irradiance over pi
    whiteWm2Sr += lit * (sphere.sends ?? 1) * irradianceWm2(luminosityW(sphere.radiusM, sphere.temperatureK), Math.hypot(...add(sphere.position, scale(nearest.sphere.position, -1)))) / Math.PI;
  }
  return { whiteWm2Sr, solids };
}
