import { commonIn, isLawInRange, KINDS, LAW_KEYS, setCommon, type Kind, type LawKey, type Settings } from '../../universe/common';
import { isStart, type Start } from '../../universe/starts';
import {
  compactStar, galaxyAddrKey, isFullStar, soundAddress, soundGround,
  type ChangeAddress, type ChangeStar, type GroundTileId,
} from '../change/address';
import { soundChange, type ChangeOp, type ChangeRecord, type ChangeValue } from '../change/updates';
import { packTileData, unpackTileData, type GroundTileDiff } from '../place/ground-tile';
import { fromText, toText } from '../place/description/text';
import type { SaveView, UniverseSave } from './write';
import { MOST_CHANGES, MOST_POINTS, MOST_TILES, soundView } from './check';
import { isUniverse } from '../../core/random/universe';
import type { GalaxyAt } from '../../universe/address/index';
import { starKey } from '../place/where';
import { attempt, broken } from '../../core/result';
import type { SaveFault } from './fault';
import { ByteReader, ByteWriter, crc32, MAGIC, readGalaxy, readStar, writeGalaxy, writeStar } from './bytes';

export const MAX_PACKED_SAVE_BYTES = 16 * 1024 * 1024;
const COMMON_SET = new Set<string>([...KINDS, ...LAW_KEYS]);
const UNKNOWN_WORLD = 255;
const SYSTEM_SETTINGS = 1 << 6;
const MAX_NAME_BYTES = 160;
const MAX_STRING_BYTES = 480;
const OPS: readonly ChangeOp[] = ['set', 'add', 'remove'];

export function packSave(save: UniverseSave): Uint8Array {
  if (!isUniverse(save.seed)) broken('a save holds a universe seed');
  if (save.world !== undefined && (!Number.isInteger(save.world) || save.world < 0 || save.world > 254)) broken('a world version is a byte');
  const w = new ByteWriter();
  for (const b of MAGIC) w.u8(b);
  w.u8(save.format);
  w.u8(save.world ?? UNKNOWN_WORLD);
  const how = commonIn(save);
  const commonEntries: [Kind | LawKey, number][] = [
    ...KINDS.flatMap(key => how[key] ? [[key, how[key]] as [Kind | LawKey, number]] : []),
    ...LAW_KEYS.flatMap(key => how[key] !== undefined ? [[key, how[key]!] as [Kind | LawKey, number]] : []),
  ].sort(([a], [b]) => a < b ? -1 : 1);
  const systems = Object.entries(how.systems ?? {}).sort(([a], [b]) => a < b ? -1 : 1);
  const flags = (systems.length ? SYSTEM_SETTINGS : 0) | (save.start ? 1 : 0) | (save.name ? 2 : 0) | (commonEntries.length ? 4 : 0)
    | (save.view ? 8 : 0) | (save.changes.length ? 16 : 0) | (save.tiles.length ? 32 : 0);
  w.u8(flags);
  w.u32(save.seed);
  w.bigvarint(save.moment);
  if (save.start) w.str(save.start);
  if (save.name) w.str(save.name);
  if (commonEntries.length) {
    w.u8(commonEntries.length);
    for (const [key, value] of commonEntries) { w.str(key); w.f64(value); }
  }
  if (systems.length) {
    w.varint(systems.length);
    for (const [key, value] of systems) { w.str(key); w.f64(value); }
  }
  if (save.view) w.str(JSON.stringify(save.view));

  if (save.changes.length || save.tiles.length) {
    const galaxies: GalaxyAt[] = [], galaxyMap = new Map<string, number>();
    const stars: ChangeStar[] = [], starMap = new Map<string, number>();
    const strings: string[] = [], stringMap = new Map<string, number>();

    const internGalaxy = (g: GalaxyAt) => {
      const k = galaxyAddrKey(g);
      let idx = galaxyMap.get(k);
      if (idx === undefined) { idx = galaxies.length; galaxies.push(g); galaxyMap.set(k, idx); }
      return idx;
    };
    const internStar = (s: ChangeStar) => {
      const compact = compactStar(s);
      const k = isFullStar(compact)
        ? `${starKey(compact)}|${compact.age}|${compact.metals}|${compact.light ?? ''}|${compact.crowd ?? ''}|${compact.dead ?? ''}`
        : starKey(compact);
      let idx = starMap.get(k);
      if (idx === undefined) { idx = stars.length; stars.push(compact); starMap.set(k, idx); }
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
  const rawStart = flags & 1 ? r.str(32) : undefined;
  const start: Start | undefined = isStart(rawStart) ? rawStart : undefined;
  if ((flags & 1) && !start) return null;
  const name = flags & 2 ? r.str(MAX_NAME_BYTES) : undefined;
  const common: Settings = {};
  if (flags & 4) {
    const count = r.u8();
    const raw: Settings = {}, seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      const key = r.str(64), value = r.f64();
      if (!COMMON_SET.has(key) || seen.has(key) || !isLawInRange(key, value)) return null;
      seen.add(key);
      raw[key as Kind | LawKey] = value;
    }
    setCommon(common, commonIn(raw));
  }
  if (flags & SYSTEM_SETTINGS) {
    const count = r.varint(), entries = new Map<string, number>();
    if (count > r.left) return null;
    for (let i = 0; i < count; i++) {
      const key = r.str(r.left), value = r.f64();
      if (!isLawInRange(key, value) || entries.has(key)) return null;
      entries.set(key, value);
    }
    setCommon(common, commonIn({ ...common, systems: Object.fromEntries(entries) }));
  }
  let saveView: SaveView | undefined;
  if (flags & 8) {
    const parsed: unknown = JSON.parse(r.str(1 << 20));
    if (!soundView(parsed)) return null;
    saveView = parsed;
  }

  const changes: ChangeRecord[] = [];
  const tiles: GroundTileDiff[] = [];
  if (flags & (16 | 32)) {
    const list = <T>(read: () => T, limit = MOST_CHANGES): T[] => { let n = r.varint(); if (n > r.left || n > limit) n = r.fail(); return Array.from({ length: n }, read); };
    const galaxies = list(() => readGalaxy(r));
    const stars = list(() => readStar(r));
    const strings = list(() => r.str(MAX_STRING_BYTES), MOST_CHANGES * 4);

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
