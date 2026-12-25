/** Bits written and read most significant first, and the checks laid over them. Whole-number arithmetic only. */
export class BitWriter {
  private readonly bits: number[] = [];
  get length() { return this.bits.length; }
  /** The lowest n bits of a whole number that is not negative. */
  put(value: number | bigint, n: number): this {
    const v = BigInt(value);
    if (v < 0n || v >> BigInt(n)) throw new RangeError(`${value} does not fit in ${n} bits`);
    for (let i = n - 1; i >= 0; i--) this.bits.push(Number(v >> BigInt(i) & 1n));
    return this;
  }
  append(other: BitWriter): this { for (const b of other.bits) this.bits.push(b); return this; }
  /** Padded with zeros to `size` bytes, or to the next whole byte. */
  bytes(size = Math.ceil(this.bits.length / 8)): Uint8Array {
    if (this.bits.length > size * 8) throw new RangeError('Too many bits');
    const out = new Uint8Array(size);
    this.bits.forEach((b, i) => { if (b) out[i >> 3]! |= 128 >> (i & 7); });
    return out;
  }
}
/** Thrown for anything a record may not hold. A reader turns it into "nothing found". */
export class BadRecord extends Error {}

export class BitReader {
  at = 0;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array) { this.data = data; }
  get left() { return this.data.length * 8 - this.at; }
  big(n: number): bigint {
    if (n > this.left) throw new BadRecord('The record ends too early');
    let v = 0n;
    for (let i = 0; i < n; i++, this.at++) v = v << 1n | BigInt(this.data[this.at >> 3]! >> (7 - (this.at & 7)) & 1);
    return v;
  }
  /** Up to 53 bits. */
  get(n: number): number { return Number(this.big(n)); }
  flag() { return this.get(1) === 1; }
}

/** Checks of 32 and 40 bits: the ordinary CRC-32 polynomial and the GSM one of degree 40. `start` ties a check to its purpose. */
export function crc(data: Uint8Array, width: 32 | 40, start: bigint): bigint {
  const poly = width === 32 ? 0x04c11db7n : 0x0004820009n, top = 1n << BigInt(width - 1), mask = (1n << BigInt(width)) - 1n;
  let c = start & mask;
  for (const byte of data) {
    c ^= BigInt(byte) << BigInt(width - 8);
    for (let i = 0; i < 8; i++) c = (c & top ? c << 1n ^ poly : c << 1n) & mask;
  }
  return c ^ mask;
}

/** A small fixed generator: layouts and scrambling must be the same for ever. */
export function chance(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = s + 0x6d2b79f5 >>> 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return (t ^ t >>> 14) >>> 0;
  };
}
/** 0 to n-1 in a fixed mixed order. */
export function shuffled(n: number, seed: number): Uint32Array {
  const next = chance(seed), out = Uint32Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = next() % (i + 1), t = out[i]!;
    out[i] = out[j]!; out[j] = t;
  }
  return out;
}
