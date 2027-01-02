import { STORE } from '../../core/math/geometry/cube';
import { cloneAddress, compactAddress, soundAddress, type ChangeAddress, type GroundTileId } from '../change/address';
import { fromText, toText } from './description/text';
import { soundStamp } from '../change/record';
import { broken } from '../../core/result';

export const DEFAULT_TILE_SCALE_M = 0.001;
const TILE_FORMAT = 1;
const FLAG_SPARSE = 1;

export interface GroundTileDiff {
  address: ChangeAddress & { star: NonNullable<ChangeAddress['star']>; body: string; ground: GroundTileId };
  side: number;
  scaleM: number;
  deltas: Int32Array;
  since?: string;
  order?: number;
}

export function isZeroTile(deltas: Int32Array): boolean {
  for (let i = 0; i < deltas.length; i++) if (deltas[i] !== 0) return false;
  return true;
}

function writeVarint(out: number[], v: number): void {
  let n = v >>> 0;
  while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n >>>= 7; }
  out.push(n);
}

function readVarint(bytes: Uint8Array, pos: { at: number }): number | null {
  let v = 0, shift = 0;
  while (pos.at < bytes.length) {
    const b = bytes[pos.at++]!;
    v |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return v >>> 0;
    shift += 7;
    if (shift > 35) return null;
  }
  return null;
}

const zigzag = (n: number): number => ((n << 1) ^ (n >> 31)) >>> 0;
const unzigzag = (n: number): number => (n >>> 1) ^ -(n & 1);

export function packTileData(side: number, scaleM: number, deltas: Int32Array): Uint8Array {
  if (!Number.isInteger(side) || side < 2 || side > 128) broken('Tile side out of range');
  if (!(scaleM > 0 && Number.isFinite(scaleM))) broken('Tile scale out of range');
  if (deltas.length !== side * side) broken('Tile deltas length must equal side * side');

  const sparse: number[] = [];
  let prev = 0, nonZero = 0;
  for (let i = 0; i < deltas.length; i++) {
    const d = deltas[i]!;
    if (d === 0) continue;
    writeVarint(sparse, i - prev);
    writeVarint(sparse, zigzag(d));
    prev = i + 1;
    nonZero++;
  }

  const rle: number[] = [];
  let idx = 0;
  while (idx < deltas.length) {
    if (deltas[idx] === 0) {
      let run = 0;
      while (idx + run < deltas.length && deltas[idx + run] === 0) run++;
      writeVarint(rle, (run << 1) | 0);
      idx += run;
    } else {
      let run = 0;
      while (idx + run < deltas.length && deltas[idx + run] !== 0) run++;
      writeVarint(rle, (run << 1) | 1);
      for (let k = 0; k < run; k++) writeVarint(rle, zigzag(deltas[idx + k]!));
      idx += run;
    }
  }

  const useSparse = sparse.length <= rle.length;
  const body = useSparse ? sparse : rle;
  const headerLen = useSparse ? 12 : 10;
  const out = new Uint8Array(headerLen + body.length);
  const view = new DataView(out.buffer);
  out[0] = (TILE_FORMAT << 4) | (useSparse ? FLAG_SPARSE : 0);
  out[1] = side;
  view.setFloat64(2, scaleM);
  if (useSparse) view.setUint16(10, nonZero);
  out.set(body, headerLen);
  return out;
}

export function unpackTileData(bytes: Uint8Array): { side: number; scaleM: number; deltas: Int32Array } | null {
  if (bytes.length < 10) return null;
  const head = bytes[0]!;
  if ((head >> 4) !== TILE_FORMAT) return null;
  const useSparse = (head & FLAG_SPARSE) !== 0;
  const side = bytes[1]!;
  if (side < 2 || side > 128) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scaleM = view.getFloat64(2);
  if (!(scaleM > 0 && Number.isFinite(scaleM))) return null;
  const total = side * side;
  const deltas = new Int32Array(total);
  const pos = { at: useSparse ? 12 : 10 };
  if (useSparse) {
    if (bytes.length < 12) return null;
    const count = view.getUint16(10);
    if (count > total) return null;
    let index = 0;
    for (let k = 0; k < count; k++) {
      const gap = readVarint(bytes, pos);
      const zz = readVarint(bytes, pos);
      if (gap === null || zz === null) return null;
      index += gap;
      if (index >= total) return null;
      deltas[index] = unzigzag(zz);
      index++;
    }
    if (pos.at !== bytes.length) return null;
  } else {
    let index = 0;
    while (index < total) {
      const token = readVarint(bytes, pos);
      if (token === null) return null;
      const run = token >>> 1;
      if (run === 0 || index + run > total) return null;
      if (token & 1) {
        for (let k = 0; k < run; k++) {
          const zz = readVarint(bytes, pos);
          if (zz === null) return null;
          deltas[index++] = unzigzag(zz);
        }
      } else {
        index += run;
      }
    }
    if (pos.at !== bytes.length) return null;
  }
  return { side, scaleM, deltas };
}

export interface SerializedGroundTile {
  address: GroundTileDiff['address'];
  data: string;
  since: string;
  order: number;
}

export function serializeGroundTile(tile: GroundTileDiff): SerializedGroundTile {
  return {
    address: compactAddress(tile.address) as GroundTileDiff['address'],
    data: toText(packTileData(tile.side, tile.scaleM, tile.deltas)),
    since: tile.since ?? '0', order: tile.order ?? 0,
  };
}

export function deserializeGroundTile(raw: unknown): GroundTileDiff | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Partial<SerializedGroundTile>;
  if (!soundAddress(x.address) || !x.address.star || !x.address.body || !x.address.ground) return null;
  if (typeof x.data !== 'string' || !soundStamp(x)) return null;
  const bytes = fromText(x.data);
  if (!bytes) return null;
  const data = unpackTileData(bytes);
  if (!data) return null;
  return {
    address: cloneAddress(x.address) as GroundTileDiff['address'],
    ...data,
    since: x.since, order: x.order,
  };
}

export function cloneGroundTile(tile: GroundTileDiff): GroundTileDiff {
  return {
    address: cloneAddress(tile.address) as GroundTileDiff['address'],
    side: tile.side,
    scaleM: tile.scaleM,
    deltas: tile.deltas.slice(),
    ...tile.since !== undefined ? { since: tile.since, order: tile.order } : {},
  };
}

export function compactGroundTile(tile: GroundTileDiff): GroundTileDiff {
  return {
    address: compactAddress(tile.address) as GroundTileDiff['address'],
    side: tile.side,
    scaleM: tile.scaleM,
    deltas: tile.deltas.slice(),
    ...tile.since !== undefined ? { since: tile.since, order: tile.order } : {},
  };
}

export function makeGroundTile(
  address: GroundTileDiff['address'],
  edits: readonly { x: number; y: number; deltaM: number }[],
  side = STORE,
  scaleM = DEFAULT_TILE_SCALE_M,
): GroundTileDiff {
  const deltas = new Int32Array(side * side);
  for (const { x, y, deltaM } of edits) {
    if (x < 0 || x >= side || y < 0 || y >= side) continue;
    deltas[y * side + x] = Math.round(deltaM / scaleM);
  }
  return { address: cloneAddress(address) as GroundTileDiff['address'], side, scaleM, deltas };
}
