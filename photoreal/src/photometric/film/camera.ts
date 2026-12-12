import type { CameraState } from '../../rosse-core/camera';
import { filmDevice, type FilmId } from './device';

// Keep the dolly position. A telescope's mosaic, sensor and focal length
// do not travel with the observer when they pick up a film camera.
export function filmCamera(camera: CameraState, id: FilmId, crop = 1): CameraState {
  const {body,lens} = filmDevice(id);
  const {width,height} = camera;
  const pitch = Math.min(body.formatMm![0]! / width, body.formatMm![1]! / height);
  const focalLength_mm = lens.focalMm!;
  const fpx = focalLength_mm*crop/pitch;
  return {...camera, focalLength_mm, sensorShortMm:pitch*Math.min(width,height),
    framingCrop:crop, digitalZoom:1, fovYDeg:360/Math.PI*Math.atan(height/(2*fpx))};
}
