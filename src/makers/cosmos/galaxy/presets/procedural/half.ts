import * as det from '../../../../../core/math/det';
const halfScale = Float32Array.from({ length: 32 }, (_, i) => det.pow2((i - 15)));

export function f16BitsToF32(h: number): number {
  const s = (h & 0x8000) !== 0 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x03ff;
  if (e === 0) {
    return s * halfScale[1]! * (m / 1024);
  }
  if (e === 31) return m === 0 ? s * Infinity : NaN;
  return s * halfScale[e]! * (1 + m / 1024);
}

export function unpackHalf2x16Bits(bits: number): [number, number] {
  return [f16BitsToF32(bits & 0xffff), f16BitsToF32((bits >>> 16) & 0xffff)];
}
