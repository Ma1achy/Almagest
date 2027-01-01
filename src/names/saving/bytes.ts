import { crc32Msb } from '../../core/math/crc32';
import { isPlace, type GalaxyAt } from '../../universe/address/index';
import { isFullStar, soundGalaxy, type ChangeStar } from '../change/address';
import { isAddress } from '../place/where';

export const MAGIC = [0x41, 0x4c, 0x4d, 0x53] as const;
const SAVE_CRC_SEED = 0x53617665;

export function crc32(data: Uint8Array, seed = SAVE_CRC_SEED): number {
  return crc32Msb(data, seed);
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

const STAR_IN_ONLY = 16;

export function writeStar(w: ByteWriter, s: ChangeStar) {
  if (s.in || !isFullStar(s)) {
    const place = s.in!;
    w.u8(STAR_IN_ONLY);
    w.u8(place[0]);
    w.svarint(place[1]); w.svarint(place[2]); w.svarint(place[3]);
    w.varint(place[4]);
    return;
  }
  const hasDead = s.dead !== undefined;
  const flags = (s.light !== undefined ? 1 : 0) | (s.crowd !== undefined ? 2 : 0) | (hasDead ? 4 : 0);
  w.u8(flags);
  w.f64(s.seed);
  w.f64(s.at[0]); w.f64(s.at[1]); w.f64(s.at[2]);
  w.f64(s.age); w.f64(s.metals);
  if (s.light !== undefined) w.f64(s.light);
  if (s.crowd !== undefined) w.u8(s.crowd);
  if (hasDead) w.f64(s.dead!);
}

export function readStar(r: ByteReader): ChangeStar {
  const flags = r.u8();
  if (flags === STAR_IN_ONLY) {
    const starIn = [r.u8(), r.svarint(), r.svarint(), r.svarint(), r.varint()] as const;
    if (!isPlace(starIn)) r.fail();
    return { in: starIn };
  }
  if (flags & ~15) r.fail();
  const seed = r.f64();
  const at: [number, number, number] = [r.f64(), r.f64(), r.f64()];
  const age = r.f64(), metals = r.f64();
  const light = flags & 1 ? r.f64() : undefined;
  const crowd = flags & 2 ? r.u8() : undefined;
  const dead = flags & 4 ? r.f64() : undefined;
  if (dead !== undefined && (!Number.isFinite(dead) || dead <= 0)) r.fail();
  const starIn = flags & 8 ? [r.u8(), r.svarint(), r.svarint(), r.svarint(), r.varint()] as const : undefined;
  return {
    seed, at, age, metals,
    ...(light !== undefined ? { light } : { light: 1 }),
    ...(crowd !== undefined ? { crowd } : {}),
    ...(dead !== undefined ? { dead } : {}),
    ...(starIn !== undefined ? { in: starIn } : {}),
  };
}
