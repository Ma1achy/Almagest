const f32Bits = new Float32Array(1);
const u32Bits = new Uint32Array(f32Bits.buffer);
const i32Bits = new Int32Array(f32Bits.buffer);

export function u32AsF32(value: number): number {
  u32Bits[0] = value >>> 0;
  return f32Bits[0]!;
}

export function i32AsF32(value: number): number {
  i32Bits[0] = value | 0;
  return f32Bits[0]!;
}

export function packU16Pair(lo: number, hi: number): number {
  return ((hi & 0xffff) << 16) | (lo & 0xffff);
}

export function packSignedHalfPair(a: number, b: number): number {
  const pa = Math.max(-32767, Math.min(32767, Math.round(a * 64)));
  const pb = Math.max(-32767, Math.min(32767, Math.round(b * 64)));
  return ((pb & 0xffff) << 16) | (pa & 0xffff);
}


export type PushVector = (a: number, b: number, c: number, d: number) => void;
export type PushChunk = (src: Float32Array) => number;
