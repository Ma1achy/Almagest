import { linkBytes } from './link';
import { finite3 } from '../../core/math/geometry/finite3';
import { MOST_WHOLE } from './description/text';
import { cloneChange, soundChange, type ChangeRecord } from '../change/updates';
import { deserializeGroundTile, isZeroTile, type GroundTileDiff } from './ground-tile';
import { readSystem, type SavedSystem } from '../../session/star-systems/system';
import { readEdits } from '../../universe/systems/edit';
import type { Address } from '../../universe/interface';
import { commonIn, invalidLawIn, setCommon, type Settings } from '../../universe/common';
import { crc } from '../picture/bits';
import { ROOM } from '../picture/tile';
import type { Vector3 } from './where';
import { attempt } from '../../core/result';
import { LAYER } from './description/format';
import { fromLayers } from './read-layers';
export { fromText, toText, WORLD } from './description/text';
export { sceneKeys } from './description/format';
export { fromLayers } from './read-layers';
export { layersOf, placeHash, writePlace, type PlaceFault } from './description/write';

type Degrees = number;

export interface PlaceCamera {
  frame?: string;
  cell?: Vector3;
  offset: Vector3;
  turn: [number, number, number, number];
  fov: Degrees;
  mode: 'orbit' | 'fly';
  walking?: boolean;
  walkMs?: number;
  level?: boolean;
  about?: string;
  pivot?: Vector3;
  mirror?: boolean;
  instrument?: string;
}
export interface PlaceRecord extends Settings {
  world: number;
    universe?: number;
  scene: { id: string; seed: number } | { galaxy: Address };
    system?: string | SavedSystem; camera: PlaceCamera; moment: bigint;
    changed?: boolean;
    state?: string;
  changes?: ChangeRecord[];
  tiles?: GroundTileDiff[];
}
export interface SavedPlace { hash: string;   universe?: number; system?: string | SavedSystem; moment: string; place?: { frame: string; cell?: Vector3; offset: Vector3 }; walking?: boolean;   about?: string; changes?: ChangeRecord[] }
export type Missing = 'settings' | 'edits' | 'lens' | 'common' | 'fraction' | 'world';
export interface ReadPlace { record: PlaceRecord;   missing: Missing[] }

export function readPlace(b: Uint8Array): ReadPlace | null {
  if (b.length < 10 || b.length > MOST_WHOLE || b[0] !== 0x41 || !(ROOM.core as readonly number[]).includes(b[1]! & 127)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.length), more = d.getUint32(2), size = b[1]! & 127, v = 6 + size + LAYER.view, n = v + (b[1]! & 128 ? LAYER.edits : 0);
  if (n + more + 4 !== b.length || d.getUint32(n + more) !== Number(crc(b.subarray(0, -4), 32, 0x506c6163n))) return null;
  const got = fromLayers({ core: b.slice(6, 6 + size), view: b.slice(6 + size, v), ...(n > v ? { edits: b.slice(v, n) } : {}) });
  if (!got || !more) return got;
  const data = attempt(() => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(n, n + more))) as unknown,
    cause => ({ kind: 'settings', cause } as const));
  if (!data.ok || !Array.isArray(data.value)) return null;
  const x: unknown[] = data.value, r = got.record;
  const [state, system, offset, turn, pivot, fov, cell, frame, editsBlob] = x;
  if (finite3(cell) && cell.every(Number.isSafeInteger) && typeof frame === 'string') {
    r.camera.cell = cell; r.camera.frame = frame;
  }
  if (typeof state === 'string' && /^#state=[\w-]+[\w=&.~-]*$/.test(state)) { r.state = state; got.missing = got.missing.filter(m => m !== 'settings'); }
  if (r.system && typeof r.system !== 'string') { const s = readSystem(system); if (s && s.seed === r.system.seed) r.system = s; }
  if (finite3(offset)) r.camera.offset = offset; if (finite3(pivot)) r.camera.pivot = pivot;
  if (Array.isArray(turn) && turn.length === 4 && turn.every(Number.isFinite) && Math.abs(Math.hypot(...turn as number[]) - 1) < 1e-6) r.camera.turn = turn as PlaceCamera['turn'];
  if (typeof fov === 'number' && fov > 0 && fov < 180) r.camera.fov = fov;
  if (editsBlob && typeof editsBlob === 'object' && !Array.isArray(editsBlob)) {
    const eb = editsBlob as { changes?: unknown; tiles?: unknown; instrument?: unknown; walkMs?: unknown; systems?: unknown };
    if (Array.isArray(eb.changes)) {
      const list = eb.changes.filter(soundChange).map(cloneChange);
      if (list.length) { r.changes = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
    }
    if (Array.isArray(eb.tiles)) {
      const list = eb.tiles.map(deserializeGroundTile).filter((t): t is GroundTileDiff => !!t && !isZeroTile(t.deltas));
      if (list.length) { r.tiles = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
    }
    if (typeof eb.instrument === 'string' && eb.instrument.length > 0 && eb.instrument.length < 64) r.camera.instrument = eb.instrument;
    if (typeof eb.walkMs === 'number' && Number.isFinite(eb.walkMs) && eb.walkMs > 0 && eb.walkMs <= 1000) r.camera.walkMs = eb.walkMs;
    if (eb.systems && typeof eb.systems === 'object' && !Array.isArray(eb.systems)) {
      if (invalidLawIn({ systems: eb.systems })) return null;
      setCommon(r, commonIn({ ...r, systems: { ...r.systems, ...(eb.systems as Record<string, number>) } }));
    }
  }
  if (r.system && typeof r.system !== 'string') {
    r.system = withOld(r.system, system);
    if ('edits' in r.system) got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits');
  }
  return got;
}
export function readHash(text: string): ReadPlace | null { const b = linkBytes(text); return b ? readPlace(b) : null; }

export function withOld(read: SavedSystem, from: unknown): SavedSystem {
  const edits = readEdits((from as { edits?: unknown } | null)?.edits);
  return Object.keys(edits).length ? { ...read, edits } as SavedSystem : read;
}
