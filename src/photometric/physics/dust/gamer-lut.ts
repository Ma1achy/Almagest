// The GAMER filter LUT as shipped: r16float, LUT_N x LUT_N x LUT_NA, the r
// channel of gamerLut for the calibrated parameters and lacunarity 2.
// Baked by tools/gamer-lut.ts; tests/unit/dust-field.test.ts checks the
// asset against a fresh bake.
import { f32ToF16Bits } from '../../types';
import { GAMER_BANDS, GAMER_DEFAULTS, GAMER_LACUNARITY, GAMER_PAIR, gamerBandOf, gamerG, gamerLut, LUT_N, LUT_NA, gamerSpectrum, type GamerParams } from './gamer';

export const GAMER_LUT_RATIO = 2;
export const GAMER_LUT_ASSET_PARAMS: GamerParams & { ratio: number; n: number; na: number } =
  { ...GAMER_DEFAULTS, ratio: GAMER_LUT_RATIO, n: LUT_N, na: LUT_NA };

/**
 * Hash of the formula the table is baked from: the transform and its blur at a few points of every band, how the
 * octaves are shared out, their spacing and the parameters. gamer-lut.json carries the baked table's own, and the
 * renderer stops on a mismatch: a table of another formula draws dust that is wrong by factors and looks plausible.
 */
export function gamerFormula(g: GamerParams = GAMER_DEFAULTS): string {
  const probe = Array.from({ length: GAMER_BANDS }, (_, b) => [0, .03, .2, 1].flatMap(r => [0, .1, .6].map(s => gamerG(r, s, gamerBandOf(g, b)).toPrecision(6))));
  return digest(new TextEncoder().encode(JSON.stringify([GAMER_LUT_ASSET_PARAMS, GAMER_PAIR, GAMER_LACUNARITY.map(x => x.toPrecision(6)),
    // Each octave's weight in its own sum: tells how many sums a band has.
    gamerSpectrum(g, GAMER_LUT_RATIO).band.map(x => x.toPrecision(6)), probe])));
}

/** Digest of gamer-lut-lanes.r16f, the table cloud/galaxy-real baked for GAMER_LANES (r channel, 64 x 64 x 5: four bands as lines, the first on surfaces). */
export const LANE_LUT_DIGEST = '683f2654';

/** FNV-1a of some bytes, as hex: also tells whether the shipped table is the one its json describes. */
export function digest(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function gamerLutR16(g: GamerParams = GAMER_DEFAULTS, ratio = GAMER_LUT_RATIO) {
  const rgba = gamerLut(g, ratio);
  const out = new Uint16Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = f32ToF16Bits(rgba[4 * i]!);
  return out;
}
