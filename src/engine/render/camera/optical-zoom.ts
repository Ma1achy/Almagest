import type { Millimetres } from '../../../core/units';
import { broken } from '../../../core/result';
import { filmDevice } from '../../../makers/cosmos/galaxy/spectrum/film-device';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { cameraFocalPx, type CameraState } from './flight/state';
import { instrumentFor } from './state';

export type LensRange = readonly [minMm: number, maxMm: number];

export function lensLimits(native: Millimetres, range?: LensRange, unlocked = false) {
  const [min,max] = range ?? [native,native];
  return {
    min, max, adjustable: unlocked || min < max,
    resolve(value: number) {
      if (!(value > 0 && Number.isFinite(value))) broken('Invalid focal length', RangeError);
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

export function setFocalLength(c: CameraState, o: ObsState, requested: Millimetres) {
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
