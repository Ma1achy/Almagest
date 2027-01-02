import { broken } from '../../../core/result';
import { packHalf2, toHalf } from '../../../core/memory/f16';
import { NONE, NONE16, type Answers, type MaterialRow } from '../../../core/physics/matter/types';

export const MATERIAL_WORDS = 16;
export const OWN_NUMBERS = 10;
const ANSWERS: (keyof Answers)[] = ['heat', 'water', 'wind', 'life', 'touch', 'time', 'radiation'];

// source: matter/base.wgsl. Codes 1–255 span 1 µm to 0.1 m. The high bit in the family byte extends the logarithmic scale to code 511. Bits 4 to 6 of the family byte hold the share of loose grains in empty space, in sevenths.
export const LOOSE_STEP = 16, DEPTH_BIT = 128, MIN_LAYER_M = 1e-6, LAYER_LOG_RANGE = 11.512925;
function depthCode(depthM: number) {
  if (depthM === 0) return 0;
  const code = 1 + Math.round(254 * Math.log(Math.max(depthM, MIN_LAYER_M) / MIN_LAYER_M) / LAYER_LOG_RANGE);
  if (!(depthM > 0 && code <= 511)) broken('Give a non-negative optical depth that fits nine bits in metres', RangeError);
  return code;
}
export const two16 = (a: number, b: number) => ((b & 0xffff) << 16 | (a & 0xffff)) >>> 0;
export const row16 = (x: number) => {
  if (x === NONE) return NONE16;
  if (!(Number.isInteger(x) && x >= 0 && x < NONE16)) broken(`Substance row ${x} does not fit 16 bits`, RangeError);
  return x;
};
const unorm4 = (v: readonly number[]) => v.reduce((w, x, i) => (w | Math.round(Math.min(Math.max(x, 0), 1) * 255) << 8 * i) >>> 0, 0);

function shareBytes(share: readonly number[]): number {
  const sum = share.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || share.some(x => !(x >= 0))) broken(`Shares of a material must be 0 or more and not all 0: ${share}`, RangeError);
  const b = share.map(x => Math.round(x / sum * 255)), most = b.indexOf(Math.max(...b));
  b[most]! += 255 - b.reduce((a, x) => a + x, 0);
  return unorm4(b.map(x => x / 255));
}

export function packMaterial(r: MaterialRow, out = new Uint32Array(MATERIAL_WORDS), at = 0): Uint32Array {
  if (r.own.length > OWN_NUMBERS) broken(`A family has ${OWN_NUMBERS} numbers of its own, not ${r.own.length}`, RangeError);
  r.sub.forEach((s, i) => { if (s === NONE && r.share[i]! > 0) broken('A share without a substance', RangeError); });
  const own = (i: number) => r.own[i] ?? 0, p = r.piece;
  if (!(r.family >= 0 && r.family < LOOSE_STEP)) broken('Fit the family index in four bits', RangeError);
  const depth = depthCode(r.thickM);
  out.set([
    (r.family | Math.round(7 * Math.min(Math.max(r.loose ?? 0, 0), 1)) * LOOSE_STEP | (depth >> 8) * DEPTH_BIT | (r.form & 255) << 8 | (r.flags & 0xffff) << 16) >>> 0, r.seed >>> 0,
    two16(row16(r.sub[0]), row16(r.sub[1])), two16(row16(r.sub[2]), row16(r.sub[3])), shareBytes(r.share),
    two16(row16(r.film), toHalf(r.filmUm)), packHalf2(r.rough, r.reliefM), packHalf2(p.length, p.height), packHalf2(p.depth, p.joint),
    unorm4(ANSWERS.slice(0, 4).map(k => r.answers[k])), unorm4([...ANSWERS.slice(4).map(k => r.answers[k]), (depth & 255) / 255]),
    ...[0, 2, 4, 6, 8].map(i => packHalf2(own(i), own(i + 1))),
  ], at);
  return out;
}
