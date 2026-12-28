import { cameraFocalPx, TOO_SHORT, type CameraState } from '../camera/flight/state';
import { filmDevice, viewExtentMm, type FilmId, type Presentation } from '../../../makers/cosmos/galaxy/spectrum/film-device';

export function viewCamera(camera: CameraState, obs: { filmDevice?: FilmId | 'telescope'; filmCrop?: number; filmPresentation?: Presentation; shaderDebugMode?: number }): CameraState {
  const id = obs.filmDevice;
  return id && id !== 'telescope' && !obs.shaderDebugMode ? filmCamera(camera, id, obs.filmCrop, obs.filmPresentation) : camera;
}

export function filmCamera(camera: CameraState, id: FilmId, crop = 1, presentation?: Presentation): CameraState {
  const {body,lens,stock} = filmDevice(id);
  const {width,height} = camera;
  const view = viewExtentMm(stock, body.formatMm!, presentation);
  const pitch = (view === body.formatMm ? Math.min : Math.max)(view[0]! / width, view[1]! / height);
  const focalLength_mm = camera.filmFocalMm ?? lens.focalMm!;
  const fpx = focalLength_mm*crop/pitch;
  return {...camera, focalLength_mm, sensorShortMm:pitch*Math.min(width,height),
    framingCrop:crop, digitalZoom:1, fovYDeg:360/Math.PI*Math.atan(height/(2*fpx))};
}

export function neededLens(camera: CameraState, id: FilmId, presentation?: Presentation): number | undefined {
  const own = filmCamera({...camera, filmFocalMm: undefined}, id, 1, presentation), ratio = cameraFocalPx(camera)*(camera.digitalZoom ?? 1)/cameraFocalPx(own);
  return ratio > TOO_SHORT && Number.isFinite(ratio) ? own.focalLength_mm!*ratio : undefined;
}
