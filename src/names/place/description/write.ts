import { linkText } from '../link';
import { positionInCore } from '../frame';
import { type NameFault, putBig, putText, putF32, putLawValue, putPositiveLawValue } from '../fields';
import { putSystem } from '../system';
import { finite3 } from '../../../core/math/geometry/finite3';
import { MOST_STATE } from './text';
import { compactChange } from '../../change/record';
import { serializeGroundTile } from '../ground-tile';
import { USUAL_UNIVERSE, isUniverse } from '../../../core/random/universe';
import { commonIn, COSMIC_KEYS, cosmicSystemKey, invalidLawIn, KINDS, LAW_IDS, LAW_KEYS, type CosmicKey } from '../../../universe/common';
import { BitWriter, crc } from '../../picture/bits';
import { ROOM } from '../../picture/tile';
import type { Layers } from '../../picture/words';
import { packGalaxy } from '../../saving/pack';
import { type Vector3 } from '../where';
import { failed, succeeded, type Result } from '../../../core/result';
import { FORMAT, MOMENT, PLACE, NAMED, sceneKey, sceneKeys, LAYER } from './format';
import type { PlaceRecord } from '../index';

export type PlaceFault = NameFault | { kind: 'camera'; message: string } | { kind: 'place'; message: string }
  | { kind: 'settings'; message: string; bytes: number };

function putOffset(w: BitWriter, v: Vector3): Result<void, PlaceFault> {
  const most = Math.max(...v.map(Math.abs)), e = most ? Math.max(-500, Math.ceil(Math.log2(most)) - PLACE + 2) : 0, q = 2 ** e;
  if (e > 500) return failed({ kind: 'place', message: 'The place is too far' });
  w.put(e + 512, 10); for (const x of v) w.put(BigInt.asUintN(PLACE, BigInt(Math.round(x / q))), PLACE);
  return succeeded(undefined);
}
function putTurn(w: BitWriter, q: readonly number[], fov: number): Result<void, PlaceFault> {
  const n = Math.hypot(...q); if (!(n > .5 && n < 2)) return failed({ kind: 'place', message: 'The direction is not a rotation' });
  let big = 0; for (let i = 1; i < 4; i++) if (Math.abs(q[i]!) > Math.abs(q[big]!)) big = i;
  const pixel = Math.min(.1, fov * Math.PI / 180 / 2160), bits = Math.max(16, Math.min(45, Math.ceil(Math.log2(5 / (pixel / 32))))), top = 2 ** (bits - 1) - 1, k = (Math.sign(q[big]!) || 1) / n;
  w.put(bits - 16, 5).put(big, 2); for (let i = 0; i < 4; i++) if (i !== big) w.put(BigInt.asUintN(bits, BigInt(Math.max(-top, Math.min(top, Math.round(q[i]! * k * Math.SQRT2 * top))))), bits);
  return succeeded(undefined);
}
const frameParts = (f: string) => { const m = /^(?:system-\d+|[a-z][a-z0-9 -]{1,30})(?:\/([^/]+)(\/ground)?)?$/.exec(f); return m && { body: m[1], ground: !!m[2] }; };
function first(r: PlaceRecord): Result<{ bytes: Uint8Array; deadSpilled?: number }, PlaceFault> {
  const w = new BitWriter().put(FORMAT, 4), c = r.camera;
  if (!Number.isInteger(r.world) || r.world < 0 || r.world > 255) return failed({ kind: 'place', message: 'Not a world version' });
  w.put(r.world, 8).put(r.changed || r.changes?.length || r.tiles?.length ? 1 : 0, 1);
  if ('galaxy' in r.scene) { w.put(1, 1); putBig(w, packGalaxy(r.scene.galaxy), 8); }
  else { if (sceneKeys().get(sceneKey(r.scene.id)) !== r.scene.id) return failed({ kind: 'place', message: 'Not a scene of the engine' }); w.put(0, 1).put(sceneKey(r.scene.id), 32); putBig(w, BigInt(r.scene.seed), 6); }
  w.put(!r.system ? 0 : r.system === 'two-suns' ? 1 : typeof r.system === 'string' ? 3 : 2, 2);
  if (typeof r.system === 'string') {
    if (r.system !== 'two-suns') {
      if (!NAMED.test(r.system)) return failed({ kind: 'place', message: 'Not the name of a system' });
      const name = putText(w, r.system);
      if (!name.ok) return name;
    }
  } else if (r.system) {
    const system = putSystem(w, r.system);
    if (!system.ok) return system;
  }
  const position = positionInCore(r);
  if (!position.ok) return position;
  const { frame, offset } = position.value;
  const f = frame === undefined ? null : frameParts(frame.replace(/\/sand@[\d.]+$/, ''));
  if (frame !== undefined && !f) return failed({ kind: 'camera', message: 'Not a frame of the scene' });
  if (f && !r.system) return failed({ kind: 'camera', message: 'A frame of a system that is not there' });
  w.put(f ? 1 : 0, 1);
  if (f) {
    const name = putText(w, f.body ?? '');
    if (!name.ok) return name;
    w.put(f.ground ? 1 : 0, 1);
  }
  if (!finite3(offset)) return failed({ kind: 'place', message: 'The place is not a number' });
  const shifted = putOffset(w, offset);
  if (!shifted.ok) return shifted;
  const turned = putTurn(w, c.turn, c.fov);
  if (!turned.ok) return turned;
  w.put(c.mode === 'orbit' ? 1 : 0, 1).put(c.walking ? 1 : 0, 1).put(c.level ? 1 : 0, 1).put(c.mirror ? 1 : 0, 1);
  if (r.moment >= MOMENT || r.moment < -MOMENT) return failed({ kind: 'place', message: 'A moment outside the clock' });
  const s = r.moment >> 32n; w.put(s < 0n ? 1 : 0, 1); putBig(w, s === -(1n << 63n) ? 0n : s < 0n ? -s : s, 6);
  const u = r.universe ?? USUAL_UNIVERSE; if (!isUniverse(u)) return failed({ kind: 'place', message: 'Not the seed of a universe' });
  const own = r.system && typeof r.system !== 'string' && r.system.crowd !== undefined ? r.system : null;
  if (u !== USUAL_UNIVERSE) w.put(1, 1).put(u, 31); else if (own) w.put(0, 1);
  let deadSpilled: number | undefined;
  if (own) {
    const hasDead = own.dead !== undefined;
    w.put(1, 1).put(own.crowd!, 5).put(hasDead ? 1 : 0, 1);
    if (hasDead) {
      if (!Number.isFinite(own.dead) || own.dead! <= 0) return failed({ kind: 'place', message: 'Not a remnant mass' });
      const massBits = new BitWriter();
      const mass = putPositiveLawValue(massBits, own.dead!);
      if (!mass.ok) return mass;
      if (w.length + 1 + massBits.length <= ROOM.core.at(-1)! * 8) w.put(1, 1).append(massBits);
      else { w.put(0, 1); deadSpilled = own.dead!; }
    }
  }
  const size = ROOM.core.find(n => n * 8 >= w.length); if (!size) return failed({ kind: 'place', message: 'The place does not fit in a picture' });
  return succeeded({ bytes: w.bytes(size), deadSpilled });
}
function second(r: PlaceRecord, hasLayerThree: boolean): Result<Uint8Array, PlaceFault> {
  const w = new BitWriter(), c = r.camera; if (!(c.fov > 0 && c.fov < 180)) return failed({ kind: 'place', message: 'The lens is out of range' });
  putF32(w, c.fov); w.put(r.moment & 0xffffffffn, 32).put(c.pivot ? 1 : 0, 1);
  if (c.pivot) { if (!finite3(c.pivot)) return failed({ kind: 'place', message: 'The pivot is not a number' }); for (const x of c.pivot) putF32(w, x); }
  w.put(c.about === undefined ? 0 : 1, 1); if (c.about !== undefined) {
    const name = putText(w, c.about.slice(0, 15));
    if (!name.ok) return name;
  }
  const how = commonIn(r); if (hasLayerThree || how.imagined || how.peoples) { for (const k of KINDS) w.put(Math.round(100 * how[k]), 7); w.put(hasLayerThree ? 1 : 0, 1); }
  return succeeded(w.bytes(LAYER.view));
}
const COSMIC_BY_SYSTEM = new Map<string, CosmicKey>(COSMIC_KEYS.map(key => [cosmicSystemKey(key), key]));
function third(r: PlaceRecord, deadSpilled?: number): Result<{ bytes: Uint8Array; hasData: boolean }, PlaceFault> {
  const w = new BitWriter(), how = commonIn(r);
  const entries: [number, number][] = LAW_KEYS
    .flatMap(key => how[key] === undefined ? [] : [[LAW_IDS[key], how[key]!] as [number, number]]);
  const extraSystems: [string, number][] = [];
  for (const [key, value] of Object.entries(how.systems ?? {})) {
    const cosmicKey = COSMIC_BY_SYSTEM.get(key);
    if (cosmicKey) entries.push([LAW_IDS[cosmicKey], value]);
    else extraSystems.push([key, value]);
  }
  entries.sort(([a], [b]) => a - b);
  extraSystems.sort(([a], [b]) => a < b ? -1 : 1);
  const instrument = r.camera.instrument;
  const walkMs = r.camera.walkMs;
  if (instrument !== undefined && (!instrument.length || instrument.length > 31)) {
    return failed({ kind: 'camera', message: 'The camera instrument name cannot fit in a picture' });
  }
  if (walkMs !== undefined && (!Number.isFinite(walkMs) || walkMs <= 0 || walkMs > 1000)) {
    return failed({ kind: 'camera', message: 'The walking pace is out of range' });
  }
  const hasTail = deadSpilled !== undefined || extraSystems.length > 0 || instrument !== undefined || walkMs !== undefined;
  const hasData = entries.length > 0 || hasTail;
  if (hasData) {
    if (entries.length > 31 || extraSystems.length > 15) {
      return failed({ kind: 'place', message: 'The universe laws do not fit in a picture layer' });
    }
    w.put(entries.length, 5);
    for (const [id, value] of entries) {
      w.put(id, 8);
      const written = putLawValue(w, value);
      if (!written.ok) return written;
    }
    if (hasTail) {
      w.put(deadSpilled !== undefined ? 1 : 0, 1);
      if (deadSpilled !== undefined) {
        const mass = putPositiveLawValue(w, deadSpilled);
        if (!mass.ok) return mass;
      }
      if (extraSystems.length > 0 || instrument !== undefined || walkMs !== undefined) {
        w.put(extraSystems.length > 0 ? 1 : 0, 1);
        if (extraSystems.length > 0) {
          w.put(extraSystems.length, 4);
          for (const [key, value] of extraSystems) {
            const keyWritten = putText(w, key);
            if (!keyWritten.ok) return keyWritten;
            const valWritten = putLawValue(w, value);
            if (!valWritten.ok) return valWritten;
          }
        }
        if (instrument !== undefined || walkMs !== undefined) {
          w.put(instrument !== undefined ? 1 : 0, 1);
          if (instrument !== undefined) {
            const instWritten = putText(w, instrument);
            if (!instWritten.ok) return instWritten;
          }
          if (walkMs !== undefined) {
            w.put(1, 1);
            const paceWritten = putPositiveLawValue(w, walkMs);
            if (!paceWritten.ok) return paceWritten;
          }
        }
      }
    }
  }
  if (w.length > LAYER.edits * 8) return failed({ kind: 'place', message: 'The universe laws do not fit in a picture layer' });
  return succeeded({ bytes: w.bytes(LAYER.edits), hasData });
}
export function layersOf(r: PlaceRecord): Result<Required<Layers>, PlaceFault> {
  const badLaw = invalidLawIn(r);
  if (badLaw) return failed({ kind: 'place', message: `Law ${badLaw.key} is out of its range` });
  const core = first(r);
  if (!core.ok) return core;
  const edits = third(r, core.value.deadSpilled);
  if (!edits.ok) return edits;
  const view = second(r, edits.value.hasData);
  if (!view.ok) return view;
  return succeeded({ core: core.value.bytes, view: view.value, edits: edits.value.bytes });
}
export function writePlace(r: PlaceRecord, size: 'whole' | 'core'): Result<Uint8Array, PlaceFault> {
  const how = commonIn(r);
  const hasUniverseEdits = !!(r.changes?.length || r.tiles?.length);
  const hasExtra = !!(hasUniverseEdits || r.camera.instrument || r.camera.walkMs !== undefined || how.systems);
  const extraEdits = hasExtra ? [{
    ...(r.changes?.length ? { changes: r.changes.map(compactChange) } : {}),
    ...(r.tiles?.length ? { tiles: r.tiles.map(serializeGroundTile) } : {}),
    ...(r.camera.instrument ? { instrument: r.camera.instrument } : {}),
    ...(r.camera.walkMs !== undefined ? { walkMs: r.camera.walkMs } : {}),
    ...(how.systems ? { systems: how.systems } : {}),
  }] : [];
  const layers = layersOf(hasUniverseEdits && !r.changed ? { ...r, changed: true } : r);
  if (!layers.ok) return layers;
  const l = layers.value;
  const tail = r.camera.cell
    ? [r.camera.cell, r.camera.frame, ...extraEdits]
    : hasExtra ? [null, null, ...extraEdits] : [];
  const text = size === 'core' ? '' : JSON.stringify([r.state ?? null, r.system && typeof r.system !== 'string' ? r.system : null, r.camera.offset, r.camera.turn, r.camera.pivot ?? null, r.camera.fov, ...tail]);
  const more = new TextEncoder().encode(text);
  if (more.length > MOST_STATE) return failed({ kind: 'settings', message: 'Too many settings', bytes: more.length });
  const extra = l.edits.some(x => x) ? l.edits : new Uint8Array(0), n = 6 + l.core.length + l.view.length + extra.length, out = new Uint8Array(n + more.length + 4), d = new DataView(out.buffer);
  out[0] = 0x41; out[1] = l.core.length | (extra.length ? 128 : 0); d.setUint32(2, more.length); out.set(l.core, 6); out.set(l.view, 6 + l.core.length); out.set(extra, 6 + l.core.length + l.view.length); out.set(more, n);
  d.setUint32(n + more.length, Number(crc(out.subarray(0, -4), 32, 0x506c6163n))); return succeeded(out);
}
export function placeHash(r: PlaceRecord, size: 'whole' | 'core' = 'whole'): Result<string, PlaceFault> {
  const bytes = writePlace(r, size);
  if (!bytes.ok) return bytes;
  return succeeded(`#at=${linkText(bytes.value, size === 'whole' && r.state)}`);
}
