import { linkBytes, linkText } from './place-link';
import { positionInCore } from './place-frame';
import { bad, need, getBig, putBig, getText, putText, getF32, putF32 } from './place-fields';
import { getSystem, putSystem } from './place-system';
import { finite3 } from '../core/finite3';
import { validMoment } from '../universe/clock';
import { MOST_WHOLE, MOST_STATE, WORLD } from './place-text';
export { fromText, toText, WORLD } from './place-text';
import { cloneChange, soundChange, type ChangeRecord } from './changes';
import { deserializeGroundTile, isZeroTile, serializeGroundTile, type GroundTileDiff } from './ground-tile';
// THE record of a place: what the album, a link and a picture keep. One record, one way of writing it, in two sizes.
//
//   whole   everything a kept view holds, with every setting (`state`): the album and the text inside a PNG
//   core    what fits out of sight in a picture's colours, and in a short link: which galaxy, the star system, where, which way, when, the lens
//
// Of a picture that was cut or squeezed perhaps only the first layer is left: then the lens is a usual one and the clock is right to a second.
// Never in it: a path, a name, an account, the date or clock of a device. All that is read counts as a stranger's: lengths, ranges and checks.
import { USUAL_UNIVERSE, isUniverse } from './universe';
import { decodeStateFromHash, encodeStateToHash } from '../engine/export';
import { SCENARIO_BY_ID } from '../makers/galaxy/presets';
import type { PersistentGalaxyState } from '../makers/galaxy/types';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, mat3ToQuat, type CameraState } from '../core/camera';
import { ensureParamDefaults } from '../session/defaults';
import { readSystem, type SavedSystem } from '../session/star-system';
import { readEdits } from '../universe/systems/edit';
import type { Address } from '../universe/interface';
import { fromStep, lawStep, lawValues } from './law-steps';
import { commonIn, KINDS, LAW_KEYS, NONE, setCommon, type Settings } from '../universe/common';
import { BORN } from '../universe/systems/remnant';
import { BadRecord, BitReader, BitWriter, crc } from './picture/bits';
import { ROOM } from './picture/tile';
import type { Layers } from './picture/words';
import { packGalaxy, unpackGalaxy } from './pack';
import { mix } from './sounds';
import { galaxyKey, type SceneAt, type V3 } from './where';
import { attempt } from '../core/result';
import type { SaveFault } from './save-fault';

export interface PlaceCamera {
  /** Id of the frame `offset` is given in: `system-5`, `two-suns/world/ground`; without it the scene's own, in its units. */ frame?: string; cell?: V3; offset: V3;
  /** The whole orientation, roll included: scene axes to camera, x y z w. */ turn: [number, number, number, number];
  /** Degrees across the height of the picture, as drawn. */ fov: number;
  mode: 'orbit' | 'fly'; walking?: boolean; /** Free of an upright direction (camera.freeZeroGFly). */ level?: boolean;
  /** Turned about: a body of the system, or a point of the scene. */ about?: string; pivot?: V3;
  /** Seen in a mirror (camera.winding). */ mirror?: boolean;
}
/** With what its universe has beside its seed (universe/common.ts): left out for none and for ours. */
export interface PlaceRecord extends Settings {
  world: number;
  /** Seed of the universe it is in (names/universe.ts); left out for the usual one, 1. */ universe?: number;
  scene: { id: string; seed: number } | { galaxy: Address };
  /** A system of the scene list by its name (kinds/planet/living/scenes.ts), or one made from its star. */ system?: string | SavedSystem; camera: PlaceCamera; moment: bigint;
  /** Settings of the galaxy or of the system differ from what the scene's seed gives. Without `state` or edits they are lost. */ changed?: boolean;
  /** Every setting, as the interface's history writes it. */ state?: string;
  changes?: ChangeRecord[];
  tiles?: GroundTileDiff[];
}
/** What a kept view is to the interface (ui/engine.ts SavedView), without the album's own name and date. */
export interface SavedPlace { hash: string; /** Seed of its universe, where that is not the usual one. */ universe?: number; system?: string | SavedSystem; moment: string; place?: { frame: string; cell?: V3; offset: V3 }; walking?: boolean; /** Id of the ball turned about. */ about?: string; changes?: ChangeRecord[] }
export type Missing = 'settings' | 'edits' | 'lens' | 'common' | 'fraction' | 'world';
export interface ReadPlace { record: PlaceRecord; /** What could not be brought along; a page says so. */ missing: Missing[] }

const FORMAT = 1, MOMENT = 1n << 95n;
// ---- where and which way ----
const PLACE = 42;                                   // bits of each part: millionths of a metre beside a world, some metres across a system
function putOffset(w: BitWriter, v: V3) {
  const most = Math.max(...v.map(Math.abs)), e = most ? Math.max(-500, Math.ceil(Math.log2(most)) - PLACE + 2) : 0, q = 2 ** e;
  if (e > 500) throw new RangeError('The place is too far');
  w.put(e + 512, 10); for (const x of v) w.put(BigInt.asUintN(PLACE, BigInt(Math.round(x / q))), PLACE);
}
const getOffset = (r: BitReader): V3 => { const e = r.get(10) - 512; return [0, 1, 2].map(() => Number(BigInt.asIntN(PLACE, r.big(PLACE))) * 2 ** e) as V3; };
/** The largest part of the turn is left out and found again from length 1. Finer for a longer lens: under a 32nd of a pixel at 2160. */
function putTurn(w: BitWriter, q: readonly number[], fov: number) {
  const n = Math.hypot(...q); if (!(n > .5 && n < 2)) throw new RangeError('The direction is not a rotation');
  let big = 0; for (let i = 1; i < 4; i++) if (Math.abs(q[i]!) > Math.abs(q[big]!)) big = i;
  const pixel = Math.min(.1, fov * Math.PI / 180 / 2160), bits = Math.max(16, Math.min(45, Math.ceil(Math.log2(5 / (pixel / 32))))), top = 2 ** (bits - 1) - 1, k = (Math.sign(q[big]!) || 1) / n;
  w.put(bits - 16, 5).put(big, 2); for (let i = 0; i < 4; i++) if (i !== big) w.put(BigInt.asUintN(bits, BigInt(Math.max(-top, Math.min(top, Math.round(q[i]! * k * Math.SQRT2 * top))))), bits);
}
function getTurn(r: BitReader): PlaceCamera['turn'] {
  const bits = r.get(5) + 16, big = r.get(2), top = 2 ** (bits - 1) - 1, q: PlaceCamera['turn'] = [0, 0, 0, 0]; let left = 1;
  need(bits <= 45, 'Not a direction');
  for (let i = 0; i < 4; i++) if (i !== big) { const v = Number(BigInt.asIntN(bits, r.big(bits))) / top / Math.SQRT2; q[i] = v; left -= v * v; }
  need(left > .2, 'Not a direction'); q[big] = Math.sqrt(left); return q;
}
/** `scene` is said by leaving the frame out; a system's own frames by the body and whether its ground is meant. */
const frameParts = (f: string) => { const m = /^(?:system-\d+|[a-z][a-z0-9 -]{1,30})(?:\/([^/]+)(\/ground)?)?$/.exec(f); if (!m) throw new RangeError('Not a frame of the scene'); return { body: m[1], ground: !!m[2] }; };
const root = (s: PlaceRecord['system']) => typeof s === 'string' ? s : `system-${s!.seed}`;
/** The name of a listed system. Whether there is one of that name is for the engine to say. */
const NAMED = /^(?!system-|two-suns$)[a-z][a-z0-9 -]{1,30}$/;
const sceneKey = (id: string) => mix(...Array.from(id, c => c.codePointAt(0)!));
let keys: Map<number, string> | undefined;
/** Scenes by the 32 bits that stand for them. A scene taken out of the engine is not found, rather than mistaken. */
export const sceneKeys = () => keys ??= new Map([...SCENARIO_BY_ID.keys()].map(id => [sceneKey(id), id]));

// ---- the core: a first layer that stands alone, a second one with the lens ----
const LAYER = { view: ROOM.view[0], edits: ROOM.edits[0] };
function first(r: PlaceRecord): Uint8Array {
  const w = new BitWriter().put(FORMAT, 4), c = r.camera;
  if (!Number.isInteger(r.world) || r.world < 0 || r.world > 255) throw new RangeError('Not a world version');
  w.put(r.world, 8).put(r.changed || r.changes?.length || r.tiles?.length ? 1 : 0, 1);
  if ('galaxy' in r.scene) { w.put(1, 1); putBig(w, packGalaxy(r.scene.galaxy), 8); }
  else { if (sceneKeys().get(sceneKey(r.scene.id)) !== r.scene.id) throw new RangeError('Not a scene of the engine'); w.put(0, 1).put(sceneKey(r.scene.id), 32); putBig(w, BigInt(r.scene.seed), 6); }
  w.put(!r.system ? 0 : r.system === 'two-suns' ? 1 : typeof r.system === 'string' ? 3 : 2, 2);
  if (typeof r.system === 'string') { if (r.system !== 'two-suns') { if (!NAMED.test(r.system)) throw new RangeError('Not the name of a system'); putText(w, r.system); } } else if (r.system) putSystem(w, r.system);
  const { frame, offset } = positionInCore(r);
  const f = frame === undefined ? null : frameParts(frame.replace(/\/sand@[\d.]+$/, ''));
  if (f && !r.system) throw new RangeError('A frame of a system that is not there');
  w.put(f ? 1 : 0, 1); if (f) { putText(w, f.body ?? ''); w.put(f.ground ? 1 : 0, 1); }
  if (!finite3(offset)) throw new RangeError('The place is not a number');
  putOffset(w, offset); putTurn(w, c.turn, c.fov);
  w.put(c.mode === 'orbit' ? 1 : 0, 1).put(c.walking ? 1 : 0, 1).put(c.level ? 1 : 0, 1).put(c.mirror ? 1 : 0, 1);
  if (r.moment >= MOMENT || r.moment < -MOMENT) throw new RangeError('A moment outside the clock');
  const s = r.moment >> 32n; w.put(s < 0n ? 1 : 0, 1); putBig(w, s === -(1n << 63n) ? 0n : s < 0n ? -s : s, 6);
  // Last, where records before it end in zeros: those of the usual universe keep their bytes, and an old reader refuses the others.
  const u = r.universe ?? USUAL_UNIVERSE; if (!isUniverse(u)) throw new RangeError('Not the seed of a universe');
  const own = r.system && typeof r.system !== 'string' && r.system.crowd !== undefined ? r.system : null;
  if (u !== USUAL_UNIVERSE) w.put(1, 1).put(u, 31); else if (own) w.put(0, 1);
  // What its place gave a star, and the mass it had where it is dead.
  if (own) { w.put(1, 1).put(own.crowd!, 5).put(own.dead ? 1 : 0, 1); if (own.dead) w.put(BORN.indexOf(own.dead), 8); }
  const size = ROOM.core.find(n => n * 8 >= w.length); if (!size) throw new RangeError('The place does not fit in a picture');
  return w.bytes(size);
}
const end = (r: BitReader) => { while (r.left) need(!r.get(Math.min(32, r.left)), 'Something stands behind the end'); };
/** Degrees when the second layer is lost. */
const USUAL = 40;
function readFirst(b: Uint8Array): PlaceRecord {
  const r = new BitReader(b); need(r.get(4) === FORMAT, 'Another format');
  const world = r.get(8), changed = r.flag(); let scene: PlaceRecord['scene'], system: PlaceRecord['system'];
  if (r.flag()) { const n = getBig(r, 8, 200); let galaxy: Address | undefined; try { galaxy = unpackGalaxy(n); if (packGalaxy(galaxy) !== n) galaxy = undefined; } catch { galaxy = undefined; } scene = { galaxy: galaxy ?? bad('Not a galaxy') }; }
  else { const id = sceneKeys().get(r.get(32)); scene = { id: id ?? bad('A scene that is not known here'), seed: Number(getBig(r, 6, 53)) }; }
  const kind = r.get(2); if (kind === 3) { system = getText(r); need(NAMED.test(system), 'Not a system'); } else if (kind) system = kind === 1 ? 'two-suns' : getSystem(r);
  let frame: string | undefined; if (r.flag()) { const body = getText(r), ground = r.flag(); need(!!system && !body.includes('/') && (!!body || !ground), 'Not a frame'); frame = root(system) + (body ? `/${body}${ground ? '/ground' : ''}` : ''); }
  const offset = getOffset(r), turn = getTurn(r), orbit = r.flag(), walking = r.flag(), level = r.flag(), mirror = r.flag(), before = r.flag(), s = getBig(r, 6, 63);
  let universe: number | undefined; if (r.left && r.flag()) { universe = r.get(31); need(isUniverse(universe) && universe !== USUAL_UNIVERSE, 'Not a universe'); }
  if (r.left && r.flag()) { need(!!system && typeof system !== 'string', 'No star'); const crowd = r.get(5), dead = r.flag() ? BORN[r.get(8)]! : undefined; system = { ...system as SavedSystem, crowd, ...dead ? { dead } : {} }; }
  end(r);
  return { world, ...universe !== undefined ? { universe } : {}, scene, ...system ? { system } : {}, ...changed ? { changed } : {}, moment: (before ? -(s || 1n << 63n) : s) << 32n, camera: { ...frame !== undefined ? { frame } : {}, offset, turn, fov: USUAL, mode: orbit ? 'orbit' : 'fly', ...walking ? { walking } : {}, ...level ? { level } : {}, ...mirror ? { mirror } : {} } };
}
function second(r: PlaceRecord): Uint8Array {
  const w = new BitWriter(), c = r.camera; if (!(c.fov > 0 && c.fov < 180)) throw new RangeError('The lens is out of range');
  putF32(w, c.fov); w.put(r.moment & 0xffffffffn, 32).put(c.pivot ? 1 : 0, 1);
  if (c.pivot) { if (!finite3(c.pivot)) throw new RangeError('The pivot is not a number'); for (const x of c.pivot) putF32(w, x); }
  w.put(c.about === undefined ? 0 : 1, 1); if (c.about !== undefined) putText(w, c.about.slice(0, 15));
  // In hundredths, last, and whether the third layer says more: records without them keep their bytes.
  const how = commonIn(r), more = LAW_KEYS.some(k => how[k] !== undefined); if (more || how.imagined || how.peoples) { for (const k of KINDS) w.put(Math.round(100 * how[k]), 7); w.put(more ? 1 : 0, 1); }
  return w.bytes(LAYER.view);
}
/** True where the third layer has more to say. */
function readSecond(b: Uint8Array, into: PlaceRecord): boolean {
  const r = new BitReader(b), fov = getF32(r), part = r.big(32), pivot = r.flag() ? [getF32(r), getF32(r), getF32(r)] as V3 : undefined, about = r.flag() ? getText(r) : undefined, how = r.left >= 14 ? { imagined: r.get(7) / 100, peoples: r.get(7) / 100 } : NONE, more = r.left > 0 && r.flag();
  need(how.imagined <= 1 && how.peoples <= 1, 'Not a share');
  need(fov > 0 && fov < 180 && (!pivot || finite3(pivot)), 'The lens is out of range'); end(r);
  into.camera.fov = fov; into.moment += part; if (pivot) into.camera.pivot = pivot; if (about !== undefined) into.camera.about = about; setCommon(into, how); return more;
}
/** Causes that are not ours: for each, in their own order, 0 for ours or one more than its steps from the least. A new one goes last; where a record ends, all is ours. */
const wide = (k: (typeof LAW_KEYS)[number]) => Math.ceil(Math.log2(lawValues(k)));
function third(r: PlaceRecord): Uint8Array {
  const w = new BitWriter(), how = commonIn(r);
  for (const k of LAW_KEYS) w.put(lawStep(k, how), wide(k));
  return w.bytes(LAYER.edits);
}
function readThird(b: Uint8Array, into: PlaceRecord) {
  const r = new BitReader(b), how: Settings = { ...commonIn(into) };
  for (const k of LAW_KEYS) {
    const n = r.get(wide(k));
    need(n < lawValues(k), 'Out of its range');
    if (n) how[k] = fromStep(k, n);
  }
  end(r); setCommon(into, how);
}
/** The layers of a hidden mark (picture/words.ts). Throws RangeError where the place cannot be told so shortly. */
export const layersOf = (r: PlaceRecord): Required<Layers> => ({ core: first(r), view: second(r), edits: third(r) });
/** Null for anything that is not a sound first layer. */
export function fromLayers(l: Layers): ReadPlace | null {
  try {
    const record = readFirst(l.core), missing: Missing[] = []; let whole = false, more = false;
    if (l.view) { const with2 = { ...record, camera: { ...record.camera } }; try { more = readSecond(l.view, with2); Object.assign(record, with2); whole = true; } catch (e) { if (!(e instanceof BadRecord)) throw e; } }
    if (!whole) missing.push('lens', 'common', 'fraction');
    if (more) { let had = false; if (l.edits) { const with3 = { ...record }; try { readThird(l.edits, with3); Object.assign(record, with3); had = true; } catch (e) { if (!(e instanceof BadRecord)) throw e; } } if (!had) missing.push('common'); }
    if (record.changed) missing.push('settings');
    if (record.world !== WORLD) missing.push('world');
    return { record, missing };
  } catch (e) { if (e instanceof BadRecord || e instanceof RangeError) return null; throw e; }
}

// ---- bytes ----
/** `whole`: for the album and a file's text; `core`: for a short link. Head, layers (the third only where it says something), settings and edits as text, check. */
export function writePlace(r: PlaceRecord, size: 'whole' | 'core'): Uint8Array {
  const hasUniverseEdits = !!(r.changes?.length || r.tiles?.length);
  const extraEdits = hasUniverseEdits ? [{ ...(r.changes?.length ? { changes: r.changes } : {}), ...(r.tiles?.length ? { tiles: r.tiles.map(serializeGroundTile) } : {}) }] : [];
  const l = layersOf(hasUniverseEdits && !r.changed ? { ...r, changed: true } : r);
  const tail = r.camera.cell
    ? [r.camera.cell, r.camera.frame, ...extraEdits]
    : hasUniverseEdits ? [null, null, ...extraEdits] : [];
  const text = size === 'core' ? '' : JSON.stringify([r.state ?? null, r.system && typeof r.system !== 'string' ? r.system : null, r.camera.offset, r.camera.turn, r.camera.pivot ?? null, r.camera.fov, ...tail]);
  const more = new TextEncoder().encode(text);
  if (more.length > MOST_STATE) throw new RangeError('Too many settings');
  const extra = l.edits.some(x => x) ? l.edits : new Uint8Array(0), n = 6 + l.core.length + l.view.length + extra.length, out = new Uint8Array(n + more.length + 4), d = new DataView(out.buffer);
  out[0] = 0x41; out[1] = l.core.length | (extra.length ? 128 : 0); d.setUint32(2, more.length); out.set(l.core, 6); out.set(l.view, 6 + l.core.length); out.set(extra, 6 + l.core.length + l.view.length); out.set(more, n);
  d.setUint32(n + more.length, Number(crc(out.subarray(0, -4), 32, 0x506c6163n))); return out;
}
/** Never throws on any bytes; null is "no place here". */
export function readPlace(b: Uint8Array): ReadPlace | null {
  if (b.length < 10 || b.length > MOST_WHOLE || b[0] !== 0x41 || !(ROOM.core as readonly number[]).includes(b[1]! & 127)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.length), more = d.getUint32(2), size = b[1]! & 127, v = 6 + size + LAYER.view, n = v + (b[1]! & 128 ? LAYER.edits : 0);
  if (n + more + 4 !== b.length || d.getUint32(n + more) !== Number(crc(b.subarray(0, -4), 32, 0x506c6163n))) return null;
  const got = fromLayers({ core: b.slice(6, 6 + size), view: b.slice(6 + size, v), ...(n > v ? { edits: b.slice(v, n) } : {}) });
  if (!got || !more) return got;
  try {
    const x = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(n, n + more))) as unknown[], r = got.record; if (!Array.isArray(x)) return null;
    const [state, system, offset, turn, pivot, fov, cell, frame, editsBlob] = x;
    if (finite3(cell) && cell.every(Number.isSafeInteger) && typeof frame === 'string') {
      r.camera.cell = cell; r.camera.frame = frame;
    }
    if (typeof state === 'string' && /^#state=[\w-]+[\w=&.~-]*$/.test(state)) { r.state = state; got.missing = got.missing.filter(m => m !== 'settings'); }
    // The numbers as they were, to the last digit; those of the layers where these are not sound.
    if (r.system && typeof r.system !== 'string') { const s = readSystem(system); if (s && s.seed === r.system.seed) r.system = s; }
    if (finite3(offset)) r.camera.offset = offset; if (finite3(pivot)) r.camera.pivot = pivot;
    if (Array.isArray(turn) && turn.length === 4 && turn.every(Number.isFinite) && Math.abs(Math.hypot(...turn as number[]) - 1) < 1e-6) r.camera.turn = turn as PlaceCamera['turn'];
    if (typeof fov === 'number' && fov > 0 && fov < 180) r.camera.fov = fov;
    if (editsBlob && typeof editsBlob === 'object' && !Array.isArray(editsBlob)) {
      const eb = editsBlob as { changes?: unknown; tiles?: unknown };
      if (Array.isArray(eb.changes)) {
        const list = eb.changes.filter(soundChange).map(cloneChange);
        if (list.length) { r.changes = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
      }
      if (Array.isArray(eb.tiles)) {
        const list = eb.tiles.map(deserializeGroundTile).filter((t): t is GroundTileDiff => !!t && !isZeroTile(t.deltas));
        if (list.length) { r.tiles = list; got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits'); }
      }
    }
    if (r.system && typeof r.system !== 'string') {
      r.system = withOld(r.system, system);
      if ('edits' in r.system) got.missing = got.missing.filter(m => m !== 'settings' && m !== 'edits');
    }
    return got;
  } catch { return null; }
}
/** A short link's part after the page's address. Browsers do not send it to the server. */
export const placeHash = (r: PlaceRecord, size: 'whole' | 'core' = 'whole') => `#at=${linkText(writePlace(r, size), size === 'whole' && r.state)}`;
/** The place in a link, or in a message with one in it. */
export function readHash(text: string): ReadPlace | null { const b = linkBytes(text); return b ? readPlace(b) : null; }

// ---- to and from what the interface keeps ----
const plain = (x: unknown) => JSON.stringify(x, (k, v: unknown) => k === 'seed' || k === 'qualityTier' || k === 'kpcPerUnit' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
function withOld(read: SavedSystem, from: unknown): SavedSystem {
  const edits = readEdits((from as { edits?: unknown } | null)?.edits);
  return Object.keys(edits).length ? { ...read, edits } as SavedSystem : read;
}
function changesInHash(hash: string): ChangeRecord[] {
  const at = hash.indexOf('&at=');
  if (at < 0 || hash.length > MOST_STATE) return [];
  const read = attempt(() => JSON.parse(atob(hash.slice(at + 4).replace(/-/g, '+').replace(/_/g, '/'))) as { changes?: unknown }, (): SaveFault => ({ kind: 'damaged file' }));
  return read.ok && Array.isArray(read.value?.changes) ? read.value.changes.filter(soundChange).map(cloneChange) : [];
}
/** Settings of a scene as the session opens it. */
const paramsOf = (id: string) => { const s = SCENARIO_BY_ID.get(id); return s && ensureParamDefaults(structuredClone(s.params)); };
const heightOf = (c: CameraState) => 360 / Math.PI * Math.atan(c.height / 2 / (cameraFocalPx(c) * (c.digitalZoom ?? 1)));
function addressOf(key: string): Address | null { const n = key.split('/').map(Number); return n.length > 4 && n.length < 10 && n.every(Number.isSafeInteger) && n[0]! > 5 && n[0]! < 13 ? { level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) } : null; }
/** Of a bookmark whose system brings its imagined life with it, that too: the picture shows it. */
const shares = (obs: PersistentGalaxyState['obs'], system?: SavedSystem | string) => { const out: Settings = {}, how = commonIn(obs), own = typeof system === 'object' ? commonIn(system).imagined : 0; setCommon(out, { ...how, imagined: Math.max(how.imagined, own) }); return out; };
/** `scene`: id of the scene that is open (session.activeScenario.id). `fov`: degrees across the height as drawn, where a film crops. `about`: id of the body turned about. Null for a hash that is none. */
export function fromSaved(v: SavedPlace, scene: string, o: { fov?: number; about?: string } = {}): PlaceRecord | null {
  if (!validMoment(v.moment)) return null;
  const about = o.about ?? v.about;
  const s = decodeStateFromHash(v.hash); if (!s?.camera || !s.params) return null;
  const c = s.camera, r = cameraRotationMatrix(c), mirror = c.winding < 0, orbit = (c.mode ?? 'orbit') === 'orbit', at = s.obs.universeAt ? addressOf(s.obs.universeAt) : null, was = paramsOf(scene);
  if (mirror) for (const i of [0, 3, 6]) r[i] = -r[i]!;
  const read = typeof v.system === 'string' ? undefined : readSystem(v.system);
  const system = typeof v.system === 'string' ? v.system === 'two-suns' || NAMED.test(v.system) ? v.system : undefined : read ? withOld(read, v.system) : undefined;
  const changes = v.changes ?? changesInHash(v.hash), old = typeof system === 'object' && 'edits' in system;
  const universe = v.universe !== undefined && v.universe !== USUAL_UNIVERSE ? { universe: v.universe } : {};
  return { world: WORLD, ...universe, ...shares(s.obs, system), scene: at ? { galaxy: at } : { id: scene, seed: s.params.seed }, ...system ? { system } : {}, ...!at && (!was || plain({ ...was, ...s.params }) !== plain(was)) || changes.length || old ? { changed: true } : {}, ...changes.length ? { changes } : {}, moment: BigInt(v.moment), state: v.hash,
    camera: { ...v.place && (system || v.place.cell) ? structuredClone(v.place) : { offset: [...cameraEye(c)] as V3 }, turn: mat3ToQuat(r), fov: o.fov ?? heightOf(c), mode: orbit ? 'orbit' : 'fly',
      ...v.walking ? { walking: true } : {}, ...c.freeZeroGFly ? { level: true } : {}, ...mirror ? { mirror } : {}, ...about !== undefined ? { about } : {}, ...orbit && !system ? { pivot: [...c.panGal] as V3 } : {} } };
}
/** `now`: the visitor's present state, whose settings stay where the record brings none. */
export function toSaved(r: PlaceRecord, now: PersistentGalaxyState): SavedPlace {
  const c = r.camera, rest = { ...r.universe !== undefined ? { universe: r.universe } : {}, ...r.system ? { system: r.system } : {}, moment: String(r.moment), ...c.frame !== undefined ? { place: { frame: c.frame, offset: c.offset, ...c.cell && { cell: c.cell } } } : {}, ...c.walking ? { walking: true } : {}, ...c.about !== undefined ? { about: c.about } : {}, ...r.changes?.length ? { changes: r.changes } : {} };
  if (r.state && decodeStateFromHash(r.state)) return { hash: r.state, ...rest };
  const s: PersistentGalaxyState & { controls?: Record<string, unknown> } = structuredClone(now);
  const { width, height } = now.camera, focal = height / 2 / Math.tan(c.fov * Math.PI / 360), cam: CameraState = { ...defaultCamera(width, height), freeZeroGFly: !!c.level, winding: c.mirror ? -1 : 1 };
  const obs = s.obs;
  if (r.universe === undefined) delete obs.universeSeed;
  else obs.universeSeed = r.universe;
  setCommon(obs, commonIn(r));
  if ('galaxy' in r.scene) { obs.enableDeepField = true; obs.universeAt = galaxyKey(r.scene.galaxy); }
  else {
    const p = paramsOf(r.scene.id);
    if (!p) throw new RangeError('Not a scene of the engine');
    s.params = { ...p, seed: r.scene.seed, qualityTier: now.params.qualityTier };
    s.controls = { ...s.controls, scenarioId: r.scene.id };
    delete obs.universeAt;
  }
  const m = matrix(c.turn), eye = c.offset, d = c.pivot && Math.hypot(...eye.map((x, i) => x - c.pivot![i]!));
  if (c.mode === 'orbit' && c.frame === undefined && c.pivot && d) {
    // orbitRotationMatrix the other way round: its last row is where the eye stands from the pivot, its last column says how the picture is turned.
    const inc = Math.atan2(Math.hypot(m[6]!, m[7]!), m[8]!), flat = Math.sin(inc) < 1e-9, az = flat ? Math.atan2(-m[1]!, m[0]!) : Math.atan2(m[6]!, m[7]!), pa = flat ? 0 : Math.atan2(m[2]!, -m[5]!), deg = 180 / Math.PI;
    Object.assign(cam, { mode: 'orbit', panGal: [...c.pivot], orbitDistance: d, inclDeg: inc * deg, azDeg: az * deg, paDeg: pa * deg, zoom: focal / (d * cam.baseScale256 * Math.min(width, height) / 256) });
  } else Object.assign(cam, { mode: 'fly', flyPos: c.frame === undefined ? [...eye] : [...(r.system && typeof r.system !== 'string' ? r.system.at : [0, 0, 0])], flyQuat: [...c.turn], fovYDeg: c.fov, flyBankRad: 0, flyVel: [0, 0, 0], goToFlight: null });
  s.camera = cam;
  return { hash: encodeStateToHash(s, true), ...rest };
}
/** Rows of a unit quaternion's rotation, as cameraRotationMatrix gives them. */
const matrix = (q: PlaceCamera['turn']) => cameraRotationMatrix({ ...defaultCamera(2, 2), mode: 'fly', flyQuat: q, winding: 1 });
export type { SceneAt };
