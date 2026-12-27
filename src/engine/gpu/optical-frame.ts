import { cameraViewKey, type CameraState } from '../../core/camera';
import type { FrameTelemetry } from '../frame-telemetry';

export function opticalView(camera: CameraState, obs: { freezeDetectorNoise?: boolean; shaderDebugMode?: number }, share: number, time?: bigint, epoch?: number, flashS?: number | null,
  written: (settings: object) => string = JSON.stringify) {
  return obs.freezeDetectorNoise || obs.shaderDebugMode
    ? [cameraViewKey(camera), camera.aim?.join('/'), camera.place?.at.cell.join('/'), share, time, epoch, flashS, written(obs)].join('|') : '';
}

export function repeatOptics(prior: FrameTelemetry, view: string, last: string, builds: number, itemsReady: boolean) {
  return !!view && view === last && prior.modelRebuilds === builds && !prior.hierarchy.spawnsThisFrame &&
    !prior.waiting && !prior.dustAccumulating && !prior.unfinished && !prior.preparing && !prior.opticsPending && itemsReady;
}
