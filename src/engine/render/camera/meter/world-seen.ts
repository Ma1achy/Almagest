import { each } from '../../../../core/math/geometry/components';
import { dot } from '../../../../core/math/vec';
import { commonFrame, convert, positionAt, sameFrame } from '../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { bandRedshift } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { channelBands } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { BodyScene } from '../../../simulate/worlds/scene';
import { cameraFocalPx, cameraPlace, type CameraState } from '../flight/state';
import { viewAxes } from '../flight/view-axes';
import type { Look } from '../graph/looks';
import { besideLook, groundShare, lookIn, worldMeter, worldShare } from './scene-exposure';

export interface WorldSeen {
  readonly own?: Look;
  readonly beside?: Look;
  readonly meter: readonly [light: number, share: number, key: number, how: number];
  readonly share: number;
  readonly ground: number;
  readonly system: boolean;
}

function worldsFromEye(scene: BodyScene, camera: CameraState, frames: FlightFrames) {
  // source: e0d9805e3 src/engine/body/frame.ts, the metres of a system are too coarse close to a sphere
  const at = cameraPlace(camera, frames), home = sameFrame(commonFrame(at.frame, scene.frame), scene.frame) ? at.frame : scene.frame;
  const eye = convert(at, home).offset, axes = viewAxes(camera, frames, home);
  return scene.spheres.filter(({ albedo }) => albedo !== undefined).map(({ position, radiusM }) => {
    const centre = convert(positionAt(scene.frame, position), home).offset, way = each(i => (centre[i]! - eye[i]!) / 1e3);
    return { eyeKm: each(i => dot(axes[i]!, way)), radiusKm: radiusM / 1e3 };
  });
}

const viewOf = (camera: CameraState) => {
  const focal = cameraFocalPx(camera);
  return { half: Math.atan(Math.hypot(camera.width, camera.height) / 2 / focal), high: 2 * Math.atan(camera.height / 2 / focal) };
};

export function worldFills(scene: BodyScene, camera: CameraState, frames: FlightFrames): boolean {
  const { half, high } = viewOf(camera);
  return worldShare(worldsFromEye(scene, camera, frames), half, high) > 0;
}

export function worldSeen(scene: BodyScene | null, obs: ObsState, camera: CameraState, frames: FlightFrames): WorldSeen {
  const bands = { channels: channelBands(obs), z: bandRedshift(obs) }, beside = besideLook(scene, obs, bands), own = lookIn(scene, obs, bands), { half, high } = viewOf(camera);
  const worlds = scene && beside ? worldsFromEye(scene, camera, frames) : [];
  return {
    own, beside, system: !!scene && !obs.exposeForGalaxy, meter: worldMeter(scene, beside ?? own, bands, obs.displayGainMult),
    share: worldShare(worlds, half, high), ground: groundShare(worlds, half, high),
  };
}
