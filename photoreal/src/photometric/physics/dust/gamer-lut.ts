// The GAMER filter LUT as shipped: r16float, LUT_N x LUT_N x LUT_NA, the r
// channel of gamerLut for the calibrated parameters and lacunarity 2.
// Baked by tools/gamer-lut.ts; tests/unit/dust-field.test.ts checks the
// asset against a fresh bake.
import { f32ToF16Bits } from '../../types';
import { GAMER_DEFAULTS, gamerLut, LUT_N, LUT_NA, type GamerParams } from './gamer';

export const GAMER_LUT_RATIO = 2;
export const GAMER_LUT_ASSET_PARAMS: GamerParams & { ratio: number; n: number; na: number } =
  { ...GAMER_DEFAULTS, ratio: GAMER_LUT_RATIO, n: LUT_N, na: LUT_NA };

export function gamerLutR16(g: GamerParams = GAMER_DEFAULTS, ratio = GAMER_LUT_RATIO) {
  const rgba = gamerLut(g, ratio);
  const out = new Uint16Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = f32ToF16Bits(rgba[4 * i]!);
  return out;
}
