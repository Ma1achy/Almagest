import { ARCSEC_PER_RADIAN } from './capture/input';
import type { CameraStageSwitches, InstrumentRecord } from './capture/records';

export const PHOTOSITE_PARAMS_BYTES = 32, PHOTOSITE_PASSES = 4;
// source: OURS, so many pictures' pixels to a photosite are read one by one, and more in two goes: a square of an odd number of them, and then such squares side by side
const AT_ONCE = 32;

export const photositeArcsec = (pixelSizeUm: number, focalLengthMm: number): number => pixelSizeUm * 1e-3 / Math.max(focalLengthMm, 1e-3) * ARCSEC_PER_RADIAN;

interface View { readonly width: number; readonly height: number; readonly stride: number; readonly pixelScaleArcsec: number }

export function packPhotosite({ medium, lens }: InstrumentRecord, stages: CameraStageSwitches, { width, height, stride, pixelScaleArcsec }: View): readonly ArrayBuffer[] {
  if (medium.kind !== 'digital' || stages.medium === false) return [];
  const wide = photositeArcsec(medium.pixelSizeUm, lens.focalLengthMm) / pixelScaleArcsec;
  if (!(wide > 1)) return [];
  const square = wide > AT_ONCE ? 2 * Math.floor(Math.sqrt(wide) / 2) + 1 : 1;
  const pass = (along: 0 | 1, step: number, taps: number) => {
    const buffer = new ArrayBuffer(PHOTOSITE_PARAMS_BYTES);
    new Uint32Array(buffer, 0, 5).set([width, height, stride, along, step]);
    new Float32Array(buffer, 20, 1)[0] = taps;
    return buffer;
  };
  return ([0, 1] as const).flatMap(along => [...square > 1 ? [pass(along, 1, square)] : [], pass(along, square, wide / square)]);
}
