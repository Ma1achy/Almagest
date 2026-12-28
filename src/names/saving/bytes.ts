import { BORN } from '../../universe/systems/stars/remnant';
import type { GalaxyAt } from '../../universe/address/index';
import { soundGalaxy } from '../change/address';
import { isAddress, type StarAt } from '../place/where';

export const MAGIC = [0x41, 0x4c, 0x4d, 0x53] as const;
const SAVE_CRC_SEED = 0x53617665;
// source: IEEE 802.3 CRC-32 polynomial 0x04c11db7 (MSB-first, same polynomial as picture/bits.ts)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = (i << 24) >>> 0;
    for (let b = 0; b < 8; b++) c = (c & 0x80000000 ? ((c << 1) ^ 0x04c11db7) : (c << 1)) >>> 0;
    t[i] = c;
  }
  return t;
})();

export function crc32(data: Uint8Array, seed = SAVE_CRC_SEED): number {
  let c = seed >>> 0;
  for (let i = 0; i < data.length; i++) c = ((c << 8) ^ CRC_TABLE[((c >>> 24) ^ data[i]!) & 0xff]!) >>> 0;
  return (~c) >>> 0;
}

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

export class ByteWriter {
  private buf = new Uint8Array(1024);
  private view = new DataView(this.buf.buffer);
  len = 0;

  private grow(need: number) {
    if (this.len + need <= this.buf.length) return;
    let size = this.buf.length;
    while (size < this.len + need) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v: number) { this.grow(1); this.buf[this.len++] = v & 0xff; }
  u32(v: number) { this.grow(4); this.view.setUint32(this.len, v >>> 0); this.len += 4; }
  f64(v: number) { this.grow(8); this.view.setFloat64(this.len, v); this.len += 8; }
  bytes(b: Uint8Array) { this.grow(b.length); this.buf.set(b, this.len); this.len += b.length; }
  varint(v: number) {
    let n = v >>> 0;
    this.grow(5);
    while (n >= 0x80) { this.buf[this.len++] = (n & 0x7f) | 0x80; n >>>= 7; }
    this.buf[this.len++] = n;
  }
  svarint(v: number) { this.varint(((v << 1) ^ (v >> 31)) >>> 0); }
  bigvarint(v: bigint) {
    let zz = v < 0n ? ((-v) << 1n) - 1n : v << 1n;
    this.grow(16);
    while (zz >= 0x80n) { this.buf[this.len++] = Number(zz & 0x7fn) | 0x80; zz >>= 7n; }
    this.buf[this.len++] = Number(zz);
  }
  str(s: string) { const b = enc.encode(s); this.varint(b.length); this.bytes(b); }
  finish(): Uint8Array {
    this.grow(4);
    this.view.setUint32(this.len, crc32(this.buf.subarray(0, this.len)));
    this.len += 4;
    return this.buf.slice(0, this.len);
  }
}

export class ByteReader {
  private readonly view: DataView;
  at = 0;
  bad = false;
  constructor(private readonly buf: Uint8Array, private readonly end = buf.length) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  fail(): 0 { this.bad = true; this.at = this.end; return 0; }
  private has(n: number) { if (this.at + n <= this.end) return true; this.fail(); return false; }
  u8(): number { return this.has(1) ? this.buf[this.at++]! : 0; }
  u32(): number { if (!this.has(4)) return 0; const v = this.view.getUint32(this.at); this.at += 4; return v; }
  f64(): number { if (!this.has(8)) return 0; const v = this.view.getFloat64(this.at); this.at += 8; return v; }
  slice(n: number): Uint8Array { if (!this.has(n)) return this.buf.subarray(0, 0); const out = this.buf.subarray(this.at, this.at + n); this.at += n; return out; }
  varint(): number {
    let v = 0, shift = 0;
    while (this.at < this.end) {
      const b = this.buf[this.at++]!;
      v |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return v >>> 0;
      shift += 7;
      if (shift > 35) break;
    }
    return this.fail();
  }
  svarint(): number { const n = this.varint(); return (n >>> 1) ^ -(n & 1); }
  bigvarint(): bigint {
    let zz = 0n, shift = 0n;
    while (this.at < this.end) {
      const b = BigInt(this.buf[this.at++]!);
      zz |= (b & 0x7fn) << shift;
      if (!(b & 0x80n)) return (zz & 1n) ? -((zz + 1n) >> 1n) : zz >> 1n;
      shift += 7n;
      if (shift > 105n) break;
    }
    this.fail();
    return 0n;
  }
  str(max = 1 << 20): string {
    const n = this.varint();
    if (n > max) this.fail();
    return dec.decode(this.slice(n));
  }
  get left(): number { return this.end - this.at; }
}

export function writeGalaxy(w: ByteWriter, g: GalaxyAt) {
  if (isAddress(g)) {
    w.u8(0);
    w.u8(g.level);
    for (const c of g.cell) w.svarint(c);
    w.u8(g.path.length);
    for (const p of g.path) w.varint(p);
  } else {
    w.u8(1);
    w.str(g.scene);
    w.f64(g.seed);
  }
}

export function readGalaxy(r: ByteReader): GalaxyAt | undefined {
  const tag = r.u8();
  let g: GalaxyAt;
  if (tag === 0) {
    const level = r.u8();
    const cell: [number, number, number] = [r.svarint(), r.svarint(), r.svarint()];
    const len = r.u8();
    if (len < 1 || len > 5) return undefined;
    g = { level, cell, path: Array.from({ length: len }, () => r.varint()) };
  } else if (tag === 1) g = { scene: r.str(64), seed: r.f64() };
  else return undefined;
  return soundGalaxy(g) ? g : undefined;
}

export function writeStar(w: ByteWriter, s: StarAt) {
  const deadIdx = s.dead !== undefined ? BORN.indexOf(s.dead) : -1;
  const flags = (s.light !== undefined ? 1 : 0) | (s.crowd !== undefined ? 2 : 0) | (deadIdx >= 0 ? 4 : 0) | (s.in ? 8 : 0);
  w.u8(flags);
  w.f64(s.seed);
  w.f64(s.at[0]); w.f64(s.at[1]); w.f64(s.at[2]);
  w.f64(s.age); w.f64(s.metals);
  if (s.light !== undefined) w.f64(s.light);
  if (s.crowd !== undefined) w.u8(s.crowd);
  if (deadIdx >= 0) w.u8(deadIdx);
  if (s.in) {
    w.u8(s.in[0]);
    w.svarint(s.in[1]); w.svarint(s.in[2]); w.svarint(s.in[3]);
    w.varint(s.in[4]);
  }
}

export function readStar(r: ByteReader): StarAt {
  const flags = r.u8();
  const seed = r.f64();
  const at: [number, number, number] = [r.f64(), r.f64(), r.f64()];
  const age = r.f64(), metals = r.f64();
  const light = flags & 1 ? r.f64() : undefined;
  const crowd = flags & 2 ? r.u8() : undefined;
  const dead = flags & 4 ? BORN[r.u8()] : undefined;
  const starIn = flags & 8 ? [r.u8(), r.svarint(), r.svarint(), r.svarint(), r.varint()] as const : undefined;
  return {
    seed, at, age, metals,
    ...(light !== undefined ? { light } : { light: 1 }),
    ...(crowd !== undefined ? { crowd } : {}),
    ...(dead !== undefined ? { dead } : {}),
    ...(starIn !== undefined ? { in: starIn } : {}),
  };
}
