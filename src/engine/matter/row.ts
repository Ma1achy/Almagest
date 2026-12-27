/** A material as 16 words and back. The shader reads the same words: `material_row` in matter.wgsl. */
import { f32ToF16Bits } from '../../makers/galaxy/types';
import { f16BitsToF32 } from '../../makers/galaxy/presets/procedural/half';
import { NONE, NONE16, type Answers, type MaterialRow } from '../../core/matter/types';

export const MATERIAL_WORDS = 16;
/** Numbers a family has for itself. */
export const OWN_NUMBERS = 10;
const ANSWERS: (keyof Answers)[] = ['heat', 'water', 'wind', 'life', 'touch', 'time', 'radiation'];

/** A thickness as one byte: 0 is none, 1 to 255 run evenly in the logarithm from 1 um to 0.1 m. */
const THIN = { from: 1e-6, to: 0.1 } as const, THIN_LN = Math.log(THIN.to / THIN.from);
const thinByte = (m: number) => m > 0 ? 1 + Math.round(254 * Math.min(Math.max(Math.log(m / THIN.from) / THIN_LN, 0), 1)) : 0;
const thinM = (b: number) => b ? THIN.from * Math.exp((b - 1) / 254 * THIN_LN) : 0;
const two16 = (a: number, b: number) => ((b & 0xffff) << 16 | (a & 0xffff)) >>> 0;
const halves = (a: number, b: number) => two16(f32ToF16Bits(a), f32ToF16Bits(b));
const row16 = (x: number) => {
  if (x === NONE) return NONE16;
  if (!(Number.isInteger(x) && x >= 0 && x < NONE16)) throw new RangeError(`Substance row ${x} does not fit 16 bits`);
  return x;
};
const unorm4 = (v: readonly number[]) => v.reduce((w, x, i) => (w | Math.round(Math.min(Math.max(x, 0), 1) * 255) << 8 * i) >>> 0, 0);
const from4 = (w: number) => [0, 8, 16, 24].map(s => (w >>> s & 255) / 255);

/** Shares as four bytes that add up to exactly 255, so that the shader need not mend them. The largest takes what rounding leaves. */
function shareBytes(share: readonly number[]): number {
  const sum = share.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || share.some(x => !(x >= 0))) throw new RangeError(`Shares of a material must be 0 or more and not all 0: ${share}`);
  const b = share.map(x => Math.round(x / sum * 255)), most = b.indexOf(Math.max(...b));
  b[most]! += 255 - b.reduce((a, x) => a + x, 0);
  return unorm4(b.map(x => x / 255));
}

export function packMaterial(r: MaterialRow, out = new Uint32Array(MATERIAL_WORDS), at = 0): Uint32Array {
  if (r.own.length > OWN_NUMBERS) throw new RangeError(`A family has ${OWN_NUMBERS} numbers of its own, not ${r.own.length}`);
  r.sub.forEach((s, i) => { if (s === NONE && r.share[i]! > 0) throw new RangeError('A share without a substance'); });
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

export function unpackMaterial(w: Uint32Array, at = 0): MaterialRow {
  const word = (i: number) => w[at + i]!, low = (i: number) => word(i) & 0xffff, high = (i: number) => word(i) >>> 16;
  const wide = (x: number) => x === NONE16 ? NONE : x, half = (i: number): [number, number] => [f16BitsToF32(low(i)), f16BitsToF32(high(i))];
  const a = [...from4(word(9)), ...from4(word(10))];
  const [rough, reliefM] = half(6), [length, height] = half(7), [depth, joint] = half(8);
  return {
    family: word(0) & 255, form: word(0) >>> 8 & 255, flags: high(0), seed: word(1),
    sub: [wide(low(2)), wide(high(2)), wide(low(3)), wide(high(3))], share: from4(word(4)) as [number, number, number, number],
    film: wide(low(5)), filmUm: f16BitsToF32(high(5)), rough, reliefM, piece: { length, height, depth, joint },
    answers: Object.fromEntries(ANSWERS.map((k, i) => [k, a[i]!])) as unknown as Answers, thickM: thinM(word(10) >>> 24), own: [11, 12, 13, 14, 15].flatMap(half),
  };
}
