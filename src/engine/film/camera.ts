import { cameraFocalPx, TOO_SHORT, type CameraState } from '../../core/camera/state';
import { filmDevice, viewExtentMm, type FilmId, type Presentation } from './device';

/** The camera the picture is made with: a film camera's own where one is in use, else the camera as it is. */
export function viewCamera(camera: CameraState, obs: { filmDevice?: FilmId | 'telescope'; filmCrop?: number; filmPresentation?: Presentation; shaderDebugMode?: number }): CameraState {
  const id = obs.filmDevice;
  return id && id !== 'telescope' && !obs.shaderDebugMode ? filmCamera(camera, id, obs.filmCrop, obs.filmPresentation) : camera;
}

// Keep the dolly position. A telescope's mosaic, sensor and focal length
// do not travel with the observer when they pick up a film camera.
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

/** The eye stays where it is when a film camera is picked up. Where the camera's own lens would make a dot of what was in view, this is the
 *  focal length, mm, that shows it as it was; undefined where its own lens will do. `camera` keeps the framing from before the film. */
export function neededLens(camera: CameraState, id: FilmId, presentation?: Presentation): number | undefined {
  const own = filmCamera({...camera, filmFocalMm: undefined}, id, 1, presentation), ratio = cameraFocalPx(camera)*(camera.digitalZoom ?? 1)/cameraFocalPx(own);
  return ratio > TOO_SHORT && Number.isFinite(ratio) ? own.focalLength_mm!*ratio : undefined;
}
