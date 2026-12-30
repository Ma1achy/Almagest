import type { Millimetres, Radians } from '../../../core/units';
import { broken, type Result } from '../../../core/result';
import { filmDevice } from '../../../makers/cosmos/galaxy/spectrum/film-device';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { cameraFocalPx, cameraFovYDeg, type CameraState } from './flight/state';
import {
  apertureForAngleM,
  apertureForPixelsM,
  DETAIL_FLOORS,
  detailReading,
  GLASS_PRESETS,
  glassFromSlider,
  glassResolution,
  rayleighRad,
  resolveGlassSetting,
  type DetailMedium,
  type DetailReading,
  type GlassFault,
  type GlassPreset,
  type GlassPresetId,
  type GlassReading,
  type GlassSetting,
} from './flight/lens/glass';
import { zoomLogField, type LockFault } from './flight/lens/lock';
import { instrumentFor } from './state';

export {
  apertureForAngleM,
  apertureForPixelsM,
  DETAIL_FLOORS,
  detailReading,
  GLASS_PRESETS,
  glassFromSlider,
  glassResolution,
  rayleighRad,
  resolveGlassSetting,
};
export type {
  DetailMedium,
  DetailReading,
  GlassFault,
  GlassPreset,
  GlassPresetId,
  GlassReading,
  GlassSetting,
};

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
  const ratio = f / lens.focal;
  c.zoom *= ratio;
  c.focalLength_mm = f*lens.relay;
  o.focalLengthM = f / 1000;
  if (c.mode === 'fly' && !c.sensorShortMm) {
    const nextFocal = cameraFocalPx(c) * ratio;
    c.fovYDeg = (360 / Math.PI) * Math.atan(c.height / (2 * nextFocal));
    return;
  }
  c.fovYDeg = cameraFovYDeg(c);
}

export function setGlassLimit(c: CameraState, setting: GlassSetting): Result<GlassReading, GlassFault> {
  const checked = resolveGlassSetting(setting);
  if (!checked.ok) return checked;
  const reading = glassResolution(cameraFocalPx(c), checked.value);
  if (!reading.ok) return reading;
  c.glass = checked.value;
  return reading;
}

export function zoomLensFactor(c: CameraState, factor: number): Result<Radians, LockFault> {
  return zoomLogField(c, factor);
}
