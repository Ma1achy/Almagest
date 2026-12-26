// Exponents are exact powers of two. Avoid two pow calls per
// heating source when unpacking the catalogue.
const halfScale = Float32Array.from({ length: 32 }, (_, i) => 2 ** (i - 15));

export function f16BitsToF32(h: number): number {
  const s = (h & 0x8000) !== 0 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x03ff;
  if (e === 0) {
    return m === 0 ? 0 : s * Math.pow(2, -14) * (m / 1024);
  }
  if (e === 31) return m === 0 ? s * Infinity : NaN;
  return s * halfScale[e]! * (1 + m / 1024);
}
