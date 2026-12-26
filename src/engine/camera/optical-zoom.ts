import { filmDevice } from '../film/device';
import type { ObsState } from '../../makers/galaxy/types';
import { cameraFocalPx, type CameraState } from '../../core/camera';
import { instrumentFor } from './camera-state';

export type LensRange = readonly [number, number];

// All distances here are mm. A single focal length describes a prime.
// The slider covers a useful interval, number entry can go beyond it.
export function lensLimits(native: number, range?: LensRange, unlocked = false) {
  const [min,max] = range ?? [native,native];
  return {
    min, max, adjustable: unlocked || min < max,
    resolve(value: number) {
      if (!(value > 0 && Number.isFinite(value))) throw new RangeError('Invalid focal length');
      return unlocked ? value : Math.min(max,Math.max(min,value));
    },
    modded: (value:number) => value < min || value > max,
  };
}

export function optics(c: CameraState, o: ObsState) {
  const device = instrumentFor(o);
  const film = o.filmDevice && o.filmDevice !== 'telescope' ? o.filmDevice : undefined;
  const native = film ? filmDevice(film).lens.focalMm! : (device.primaryFocalLengthM ?? device.focalLengthM) * 1000;
  const relay = film ? 1 : device.focalLengthM*1000/native;
  const custom = !film && !!device.virtualCamera;
  const range: LensRange | undefined = custom ? [.001,Number.MAX_VALUE] :
    !film && device.lens && o.zoomLens ? [70,200] : undefined;
  const focal = film ? c.filmFocalMm ?? native : (c.focalLength_mm ?? native*relay)/relay;
  return {film, custom, native, focal, relay, ...lensLimits(native,range,o.unlockOptics)};
}

/** Set the primary focal length. The projected camera includes any relay. */
export function setFocalLength(c: CameraState, o: ObsState, requested: number) {
  const lens = optics(c,o);
  const f = lens.resolve(requested);
  if (lens.film) {
    c.filmFocalMm = f === lens.native ? undefined : f;
    o.focalLengthM = f/1000;
    return;
  }
  c.zoom *= f / lens.focal;
  c.focalLength_mm = f*lens.relay;
  o.focalLengthM = f / 1000;
  c.fovYDeg = 360/Math.PI * Math.atan(c.height/(2*cameraFocalPx(c)));
}
