// source: IEEE 754-2008 binary16 conversion with round-to-nearest-even for WGSL unpack2x16float storage buffers.
const f32Slot = new Float32Array(1);
const u32Slot = new Uint32Array(f32Slot.buffer);

export function floatToHalf(value: number): number {
  f32Slot[0] = value;
  const bits = u32Slot[0]!;
  const sign = (bits >>> 16) & 0x8000;
  const exp = ((bits >>> 23) & 0xff) - 112;
  const frac = bits & 0x7fffff;
  if (exp === 143) return sign | 0x7c00 | (frac !== 0 ? 0x0200 : 0);
  if (exp >= 31) return sign | 0x7c00;
  if (exp <= 0) {
    if (exp < -10) return sign;
    const sub = frac | 0x800000;
    const shift = 14 - exp;
    const rounded = sub + ((1 << (shift - 1)) - 1) + ((sub >>> shift) & 1);
    return sign | (rounded >>> shift);
  }
  const rounded = frac + 0xfff + ((frac >>> 13) & 1);
  return sign | (((exp << 10) + (rounded >>> 13)) & 0x7fff);
}

export function packHalf2(lo: number, hi: number): number {
  return (floatToHalf(lo) | (floatToHalf(hi) << 16)) >>> 0;
}
