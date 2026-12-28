import { broken } from '../../core/result';
import { f32ToF16Bits } from '../../makers/galaxy/types';
import { NONE, NONE16, type Answers, type MaterialRow } from '../../core/matter/types';

export const MATERIAL_WORDS = 16;
export const OWN_NUMBERS = 10;
const ANSWERS: (keyof Answers)[] = ['heat', 'water', 'wind', 'life', 'touch', 'time', 'radiation'];

/** A thickness as one byte: 0 is none, 1 to 255 run evenly in the logarithm from 1 um to 0.1 m. */
const THIN = { from: 1e-6, to: 0.1 } as const, THIN_LN = Math.log(THIN.to / THIN.from);
const thinByte = (m: number) => m > 0 ? 1 + Math.round(254 * Math.min(Math.max(Math.log(m / THIN.from) / THIN_LN, 0), 1)) : 0;
const two16 = (a: number, b: number) => ((b & 0xffff) << 16 | (a & 0xffff)) >>> 0;
const halves = (a: number, b: number) => two16(f32ToF16Bits(a), f32ToF16Bits(b));
const row16 = (x: number) => {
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
  out.set([
    (r.family & 255 | (r.form & 255) << 8 | (r.flags & 0xffff) << 16) >>> 0, r.seed >>> 0,
    two16(row16(r.sub[0]), row16(r.sub[1])), two16(row16(r.sub[2]), row16(r.sub[3])), shareBytes(r.share),
    two16(row16(r.film), f32ToF16Bits(r.filmUm)), halves(r.rough, r.reliefM), halves(p.length, p.height), halves(p.depth, p.joint),
    unorm4(ANSWERS.slice(0, 4).map(k => r.answers[k])), unorm4([...ANSWERS.slice(4).map(k => r.answers[k]), thinByte(r.thickM) / 255]),
    ...[0, 2, 4, 6, 8].map(i => halves(own(i), own(i + 1))),
  ], at);
  return out;
}
