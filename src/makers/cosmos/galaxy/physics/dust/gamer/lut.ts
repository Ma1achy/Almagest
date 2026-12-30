import { f32ToF16Bits } from '../../../types';
import { GAMER_BANDS, GAMER_DEFAULTS, GAMER_LACUNARITY, GAMER_PAIR, gamerBandOf, gamerSums, gamerG, computeGamerLut, LUT_N, LUT_NA, gamerSpectrum, type GamerParams } from './index';

export const GAMER_LUT_RATIO = 2;
export const GAMER_LUT_ASSET_PARAMS: GamerParams & { ratio: number; n: number; na: number } =
  { ...GAMER_DEFAULTS, ratio: GAMER_LUT_RATIO, n: LUT_N, na: LUT_NA };

export function gamerFormula(g: GamerParams = GAMER_DEFAULTS): string {
  const probe = Array.from({ length: GAMER_BANDS }, (_, b) => [0, .03, .2, 1].flatMap(r => [0, .1, .6].map(s => gamerG(r, s, gamerBandOf(g, b), gamerSums(g, b).length).toPrecision(6))));
  return digest(new TextEncoder().encode(JSON.stringify([{ ...GAMER_LUT_ASSET_PARAMS, ...g }, GAMER_PAIR, GAMER_LACUNARITY.map(x => x.toPrecision(6)),
    gamerSpectrum(g, GAMER_LUT_RATIO).band.map(x => x.toPrecision(6)), probe])));
}

export function digest(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function gamerLutR16(g: GamerParams = GAMER_DEFAULTS, ratio = GAMER_LUT_RATIO) {
  const rgba = computeGamerLut(g, ratio, LUT_N, LUT_NA);
  const out = new Uint16Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = f32ToF16Bits(rgba[4 * i]!);
  return out;
}
