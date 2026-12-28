import { failed, succeeded, type Result } from '../../../core/result';
// source: tools/build/tables/aces.py, half-float RGBA cube followed by four rows of 363 vec4f.
export const CUBE_SIDE = 65, CUBE_BYTES = CUBE_SIDE ** 3 * 8, GAMUT_BYTES = 4 * 363 * 16;

export function gamutTable(bytes: Uint8Array): Result<Uint8Array, { kind: 'length'; bytes: number; required: number }> {
  if (bytes.byteLength !== CUBE_BYTES + GAMUT_BYTES) return failed({ kind: 'length', bytes: bytes.byteLength, required: CUBE_BYTES + GAMUT_BYTES });
  return succeeded(bytes.subarray(CUBE_BYTES));
}
