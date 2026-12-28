import { commonIn, KINDS, LAW_KEYS, setCommon, type Settings } from '../../universe/common';
import { BORN } from '../../universe/systems/stars/remnant';
import {
  galaxyAddrKey, soundAddress, soundGalaxy, soundGround,
  type ChangeAddress, type GroundTileId,
} from '../change/address';
import { soundChange, type ChangeOp, type ChangeRecord, type ChangeValue } from '../change/updates';
import { packTileData, unpackTileData, type GroundTileDiff } from '../place/ground-tile';
import { fromText, toText } from '../place/text';
import type { SaveView, UniverseSave } from './write';
import { MOST_CHANGES, MOST_POINTS, MOST_TILES } from './check';
import { isUniverse } from '../../core/random/universe';
import type { GalaxyAt } from '../../universe/address/index';
import { isAddress, starKey, type StarAt } from '../place/where';
import { attempt, broken } from '../../core/result';
import type { SaveFault } from './fault';

const MAGIC = [0x41, 0x4c, 0x4d, 0x53] as const;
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

function crc32(data: Uint8Array, seed = SAVE_CRC_SEED): number {
  let c = seed >>> 0;
  for (let i = 0; i < data.length; i++) c = ((c << 8) ^ CRC_TABLE[((c >>> 24) ^ data[i]!) & 0xff]!) >>> 0;
  return (~c) >>> 0;
}
export const MAX_PACKED_SAVE_BYTES = 16 * 1024 * 1024;
const STARTS = ['spiral', 'barred', 'elliptical', 'cluster', 'void'] as const;
const COMMON_KEYS = [...KINDS, ...LAW_KEYS] as const;
const UNKNOWN_WORLD = 255;
const OPS: readonly ChangeOp[] = ['set', 'add', 'remove'];
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

class ByteWriter {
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

class ByteReader {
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

function writeGalaxy(w: ByteWriter, g: GalaxyAt) {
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

function readGalaxy(r: ByteReader): GalaxyAt | undefined {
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

function writeStar(w: ByteWriter, s: StarAt) {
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

function readStar(r: ByteReader): StarAt {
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

export function packSave(save: UniverseSave): Uint8Array {
  if (!isUniverse(save.seed)) broken('a save holds a universe seed');
  if (save.world !== undefined && (!Number.isInteger(save.world) || save.world < 0 || save.world > 254)) broken('a world version is a byte');
  const w = new ByteWriter();
  for (const b of MAGIC) w.u8(b);
  w.u8(save.format);
  w.u8(save.world ?? UNKNOWN_WORLD);
  const how = commonIn(save);
  const commonEntries = COMMON_KEYS.flatMap((k, idx) => {
    const v = how[k];
    if (k === 'imagined' || k === 'peoples') return v ? [[idx, v] as const] : [];
    return v !== undefined ? [[idx, v] as const] : [];
  });
  const flags = (save.start ? 1 : 0) | (save.name ? 2 : 0) | (commonEntries.length ? 4 : 0)
    | (save.view ? 8 : 0) | (save.changes.length ? 16 : 0) | (save.tiles.length ? 32 : 0);
  w.u8(flags);
  w.u32(save.seed);
  w.bigvarint(save.moment);
  if (save.start) w.u8(Math.max(0, STARTS.indexOf(save.start)));
  if (save.name) w.str(save.name);
  if (commonEntries.length) {
    w.u8(commonEntries.length);
    for (const [idx, v] of commonEntries) { w.u8(idx); w.f64(v); }
  }
  if (save.view) w.str(JSON.stringify(save.view));

  if (save.changes.length || save.tiles.length) {
    const galaxies: GalaxyAt[] = [], galaxyMap = new Map<string, number>();
    const stars: StarAt[] = [], starMap = new Map<string, number>();
    const strings: string[] = [], stringMap = new Map<string, number>();

    const internGalaxy = (g: GalaxyAt) => {
      const k = galaxyAddrKey(g);
      let idx = galaxyMap.get(k);
      if (idx === undefined) { idx = galaxies.length; galaxies.push(g); galaxyMap.set(k, idx); }
      return idx;
    };
    const internStar = (s: StarAt) => {
      const k = `${starKey(s)}|${s.age}|${s.metals}|${s.light ?? ''}|${s.crowd ?? ''}|${s.dead ?? ''}`;
      let idx = starMap.get(k);
      if (idx === undefined) { idx = stars.length; stars.push(s); starMap.set(k, idx); }
      return idx;
    };
    const internStr = (s: string) => {
      let idx = stringMap.get(s);
      if (idx === undefined) { idx = strings.length; strings.push(s); stringMap.set(s, idx); }
      return idx;
    };

    const changeRefs = save.changes.map(c => ({
      c,
      g: internGalaxy(c.address.galaxy),
      s: c.address.star ? internStar(c.address.star) : -1,
      b: c.address.body !== undefined ? internStr(c.address.body) : -1,
      t: c.address.thing !== undefined ? internStr(c.address.thing) : -1,
      f: c.op === 'set' ? internStr(c.field) : -1,
      vStr: typeof c.value === 'string' ? internStr(c.value) : -1,
    }));
    const tileRefs = save.tiles.map(t => ({
      t,
      g: internGalaxy(t.address.galaxy),
      s: internStar(t.address.star),
      b: internStr(t.address.body),
      bytes: packTileData(t.side, t.scaleM, t.deltas),
    }));

    w.varint(galaxies.length);
    for (const g of galaxies) writeGalaxy(w, g);
    w.varint(stars.length);
    for (const s of stars) writeStar(w, s);
    w.varint(strings.length);
    for (const s of strings) w.str(s);

    if (save.changes.length) {
      w.varint(changeRefs.length);
      for (const ref of changeRefs) {
        const { c } = ref;
        const opCode = OPS.indexOf(c.op);
        const valType = c.value === undefined ? 0 : typeof c.value === 'number' ? 1 : typeof c.value === 'string' ? 2 : 3;
        const mask = (ref.s >= 0 ? 1 : 0) | (ref.b >= 0 ? 2 : 0) | (c.address.ground ? 4 : 0) | (ref.t >= 0 ? 8 : 0) | (valType << 4);
        w.u8((opCode << 6) | mask);
        w.varint(ref.g);
        if (ref.s >= 0) w.varint(ref.s);
        if (ref.b >= 0) w.varint(ref.b);
        if (c.address.ground) {
          w.u8(c.address.ground.face); w.u8(c.address.ground.level);
          w.varint(c.address.ground.i); w.varint(c.address.ground.j);
        }
        if (ref.t >= 0) w.varint(ref.t);
        w.bigvarint(BigInt(c.since)); w.varint(c.order);
        if (opCode === 0) w.varint(ref.f);
        if (valType === 1) w.f64(c.value as number);
        else if (valType === 2) w.varint(ref.vStr);
        else if (valType === 3) w.u8(c.value ? 1 : 0);
      }
    }

    if (save.tiles.length) {
      w.varint(tileRefs.length);
      for (const ref of tileRefs) {
        w.varint(ref.g);
        w.varint(ref.s);
        w.varint(ref.b);
        const gr = ref.t.address.ground;
        w.u8(gr.face); w.u8(gr.level); w.varint(gr.i); w.varint(gr.j);
        w.bigvarint(BigInt(ref.t.since ?? '0')); w.varint(ref.t.order ?? 0);
        w.varint(ref.bytes.length);
        w.bytes(ref.bytes);
      }
    }
  }
  return w.finish();
}

export function unpackSave(bytes: Uint8Array): UniverseSave | null {
  if (bytes.length < 15 || bytes.length > MAX_PACKED_SAVE_BYTES) return null;
  for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const storedCrc = view.getUint32(bytes.length - 4);
  if (storedCrc !== crc32(bytes.subarray(0, -4))) return null;
  const read = attempt(() => unpackBody(bytes), (): SaveFault => ({ kind: 'damaged file' }));
  return read.ok ? read.value : null;
}

function unpackBody(bytes: Uint8Array): UniverseSave | null {
  const r = new ByteReader(bytes, bytes.length - 4);
  r.at = 4;
  const format = r.u8(), world = r.u8(), flags = r.u8();
  if (format !== 1) return null;
  const seed = r.u32();
  if (!isUniverse(seed)) return null;
  const moment = r.bigvarint();
  const start = flags & 1 ? STARTS[r.u8()] : undefined;
  if ((flags & 1) && !start) return null;
  const name = flags & 2 ? r.str(120) : undefined;
  const common: Settings = {};
  if (flags & 4) {
    const count = r.u8();
    const raw: Settings = {};
    for (let i = 0; i < count; i++) {
      const key = COMMON_KEYS[r.u8()];
      if (!key) return null;
      raw[key] = r.f64();
    }
    setCommon(common, commonIn(raw));
  }
  let saveView: SaveView | undefined;
  if (flags & 8) {
    const parsed = JSON.parse(r.str(1 << 20)) as SaveView;
    if (!parsed || typeof parsed !== 'object' || !parsed.scene || !parsed.camera) return null;
    saveView = parsed;
  }

  const changes: ChangeRecord[] = [];
  const tiles: GroundTileDiff[] = [];
  if (flags & (16 | 32)) {
    const list = <T>(read: () => T): T[] => { let n = r.varint(); if (n > r.left || n > MOST_CHANGES) n = r.fail(); return Array.from({ length: n }, read); };
    const galaxies = list(() => readGalaxy(r));
    const stars = list(() => readStar(r));
    const strings = list(() => r.str(256));

    if (flags & 16) {
      const count = r.varint();
      if (count > MOST_CHANGES) return null;
      for (let i = 0; i < count; i++) {
        const head = r.u8();
        const op = OPS[head >> 6];
        if (!op) return null;
        const valType = (head >> 4) & 3;
        const galaxy = galaxies[r.varint()];
        if (!galaxy) return null;
        const star = head & 1 ? stars[r.varint()] : undefined;
        const body = head & 2 ? strings[r.varint()] : undefined;
        const ground: GroundTileId | undefined = head & 4
          ? { face: r.u8(), level: r.u8(), i: r.varint(), j: r.varint() }
          : undefined;
        const thing = head & 8 ? strings[r.varint()] : undefined;
        const since = String(r.bigvarint()), order = r.varint();
        const field = op === 'set' ? strings[r.varint()] : '';
        if ((head & 1) && !star || (head & 2) && body === undefined || (head & 8) && thing === undefined || field === undefined) return null;
        let value: ChangeValue | undefined;
        if (valType === 1) value = r.f64();
        else if (valType === 2) { value = strings[r.varint()]; if (value === undefined) return null; }
        else if (valType === 3) value = r.u8() !== 0;
        const address: ChangeAddress = {
          galaxy,
          ...(star ? { star } : {}),
          ...(body !== undefined ? { body } : {}),
          ...(ground ? { ground } : {}),
          ...(thing !== undefined ? { thing } : {}),
        };
        const rec: ChangeRecord = { op, address, field, since, order, ...(value !== undefined ? { value } : {}) };
        if (!soundChange(rec)) return null;
        changes.push(rec);
      }
    }

    if (flags & 32) {
      const count = r.varint();
      if (count > MOST_TILES) return null;
      let points = 0;
      for (let i = 0; i < count; i++) {
        const galaxy = galaxies[r.varint()], star = stars[r.varint()], body = strings[r.varint()];
        if (!galaxy || !star || body === undefined) return null;
        const ground: GroundTileId = { face: r.u8(), level: r.u8(), i: r.varint(), j: r.varint() };
        if (!soundGround(ground)) return null;
        const address = { galaxy, star, body, ground };
        if (!soundAddress(address)) return null;
        const since = String(r.bigvarint()), order = r.varint();
        const dataLen = r.varint();
        const packed = r.slice(dataLen);
        if ((points += (packed[1] ?? 0) ** 2) > MOST_POINTS) return null;
        const data = unpackTileData(packed);
        if (!data) return null;
        tiles.push({ address, ...data, since, order });
      }
    }
  }
  if (r.bad || r.left !== 0) return null;
  return {
    format, ...(world !== UNKNOWN_WORLD ? { world } : {}), seed, moment, ...common,
    ...(start ? { start } : {}),
    ...(name ? { name } : {}),
    ...(saveView ? { view: saveView } : {}),
    changes, tiles,
  };
}

export const saveHash = (save: UniverseSave): string => `#save=${toText(packSave(save))}`;

export function readSaveHash(text: string): UniverseSave | null {
  const m = /#save=([A-Za-z0-9_-]+)/.exec(text);
  if (!m) return null;
  const bytes = fromText(m[1]!, MAX_PACKED_SAVE_BYTES);
  return bytes ? unpackSave(bytes) : null;
}
