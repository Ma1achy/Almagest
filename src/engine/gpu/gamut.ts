// source: tools/bake-aces.py, half-float RGBA cube followed by four rows of 363 vec4f.
export const CUBE_SIDE = 65, CUBE_BYTES = CUBE_SIDE ** 3 * 8, GAMUT_BYTES = 4 * 363 * 16;

export function gamutTable(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength !== CUBE_BYTES + GAMUT_BYTES) throw new Error('Invalid ACES LUT length');
  return bytes.subarray(CUBE_BYTES);
}
