import type { DisplayResponse } from '../../../../engine/render/camera/graph/display-response';
import { HALO } from '../gas/view';

export const DEVELOP_UNIFORM_FLOATS = 4 * (4 + 32);

export function packDevelopParams(
  width: number,
  height: number,
  exposure: number,
  curve: DisplayResponse,
  options: {
    readonly saturation?: number;
    readonly haloShare?: number;
    readonly haloWidthPx?: number;
    readonly points?: readonly (readonly number[])[];
  } = {},
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(DEVELOP_UNIFORM_FLOATS);
  const floats = new Float32Array(words.buffer);
  const pts = options.points ?? [];
  const count = Math.min(16, pts.length);
  words[0] = width;
  words[1] = height;
  words[2] = count;
  words[3] = 0;
  floats[4] = exposure;
  floats[5] = options.saturation ?? curve.saturation;
  floats[6] = curve.peakCrosstalk;
  floats[7] = curve.luminanceCrosstalk;
  floats[8] = curve.expNumerator;
  floats[9] = curve.expDenominator;
  floats[10] = curve.powerGamma;
  floats[11] = curve.powerHalfPoint;
  floats[12] = options.haloShare ?? 0;
  floats[13] = HALO;
  floats[14] = count;
  floats[15] = options.haloWidthPx ?? 1600;
  for (let i = 0; i < count; i++) {
    const pt = pts[i]!;
    const base = 16 + 8 * i;
    floats[base] = pt[0]!;
    floats[base + 1] = pt[1]!;
    floats[base + 4] = pt[2]!;
    floats[base + 5] = pt[3]!;
    floats[base + 6] = pt[4]!;
  }
  return words;
}
