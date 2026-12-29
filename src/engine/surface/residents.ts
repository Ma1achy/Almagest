/**
 * Which things have their rows in the pool, and which made meshes. A thing enters when it is first drawn and leaves when the room is wanted and nobody has drawn it for a while. When all that is there is
 * in the picture, what is largest in it has the room: the smallest gives way, and is drawn in its coarser form. `size`: half the width of a thing over its distance.
 */
import type { Bands } from '../body/frame';
import type { Moment } from '../../universe/clock';
import { layoutsOf, materialsOf, rowValues } from '../compose';
import type { Entry } from '../items';
import { JOINT_WORDS } from '../joints';
import { jobKey } from '../jobs';
import type { Made } from '../kind';
import type { MaterialRowOf } from '../rows';
import { HEAD } from './head';
import { Pool } from './pool';

export interface Resident { entry: Entry; slot: number; rowAt: number; piecesAt: number; pieces: number; pieceWords: number; /** Of its joints; 0 without any. */ jointsAt: number; joints: number; bands: string; moment: Moment; last: number; /** In the last picture it was drawn in. */ size: number; /** Another number each time a thing is brought in. */ serial: number }
export interface MadeAt extends Pick<Made, 'parts' | 'regions' | 'error'> { words: number; wordsAt: number; index: number; indexAt: number; /** Drawn without a list, for each piece. */ corners: number; last: number; size: number }

/** Pictures a thing is kept for that nobody draws. */
const KEEP = 240;
/** What gives way is smaller by this than what comes: two of nearly one size do not take each other's place again and again. */
const SMALLER = 0.8;

export class Residents {
  private readonly items = new Map<string, Resident>();
  private readonly errors = new Map<string, NonNullable<Made['error']>>();
  private readonly made = new Map<string, MadeAt>();
  private readonly slots: number[] = [];
  private picture = 0; private serial = 0;
  readonly pool: Pool;

  constructor(device: GPUDevice, most: number, private readonly materialRow: MaterialRowOf) { this.pool = new Pool(device, most * HEAD.words); for (let i = most - 1; i >= 0; i--) this.slots.push(i); }

  next(): void {
    this.picture++;
    if (this.picture % 60) return;
    for (const [key, r] of this.items) if (r.last < this.picture - KEEP) this.leave(key, r);
    if (this.pool.usedWords > 0.75 * this.pool.mostWords) for (const [key, m] of this.made) if (m.last < this.picture - KEEP) this.forgetMade(key, m);
  }

  /** The thing's rows, written where they are new. Null: no room, and it is left out of this picture. */
  item(entry: Entry, t: Moment, bands: Bands, bandsKey: string, size = 0): Resident | null {
    let r = this.items.get(entry.key);
    if (entry.item.whole && entry.kind.refine) {
      const { kind, item } = entry;
      for (const level of kind.levels) {
        const name = level.needs?.job;
        if (!name) continue;
        const input = kind.jobs![name]!.of?.(item.data) ?? item.data;
        const parts = this.made.get(jobKey(kind, name, input))?.parts;
        if (!parts) continue;
        entry.item = kind.refine!(item, parts);
        entry.reachM = kind.reachM(entry.item);
        if (r) { this.leave(entry.key, r); r = undefined; }
        break;
      }
    }
    if (r && r.entry !== entry) { this.leave(entry.key, r); r = undefined; }
    const { row, piece } = layoutsOf(entry.kind), k = entry.kind, materialRow = materialsOf(k, this.materialRow), data = entry.item.data as object, words = this.pool;
    if (!r) {
      const list = entry.item.pieces, pieces = list?.length ?? 1, slot = this.slots.pop();
      if (slot === undefined) return this.squeeze() || this.yields(size, 0, true) ? this.item(entry, t, bands, bandsKey, size) : null;
      const rowAt = words.take(row.words), piecesAt = rowAt < 0 || !pieces ? -1 : words.take(pieces * piece.words, piece.words);
      const joints = k.joints?.count(data) ?? 0, jointsAt = rowAt < 0 || !joints ? 0 : words.take(joints * JOINT_WORDS);
      if (rowAt < 0 || piecesAt < 0 && pieces || jointsAt < 0) {
        if (rowAt >= 0) words.give(rowAt, row.words);
        if (piecesAt >= 0) words.give(piecesAt, pieces * piece.words);
        if (jointsAt > 0) words.give(jointsAt, joints * JOINT_WORDS);
        this.slots.push(slot);
        return this.squeeze() || this.yields(size, row.words + pieces * piece.words + joints * JOINT_WORDS) ? this.item(entry, t, bands, bandsKey, size) : null;
      }
      r = { entry, slot, rowAt, piecesAt, pieces, pieceWords: piece.words, jointsAt, joints, bands: bandsKey, moment: t, last: this.picture, size, serial: ++this.serial };
      row.write(rowValues(k, data, t, bands), words.words, rowAt, materialRow);
      words.touch(rowAt, row.words);
      for (let i = 0; i < pieces; i++) {
        const at = piecesAt + i * piece.words;
        words.words[at] = slot * HEAD.words;
        if (list) piece.write(k.piece!.values(list[i] as object), words.words, at, materialRow);
      }
      if (pieces) words.touch(piecesAt, pieces * piece.words);
      this.items.set(entry.key, r);
      this.pose(r, t);
    }
    r.last = this.picture; r.size = size;
    if (k.joints && r.moment !== t) { this.pose(r, t); if (!k.time) r.moment = t; }
    if (k.time && r.moment !== t) { row.write(k.time(data, t) as Record<string, unknown>, words.words, r.rowAt, materialRow, 'time'); words.touch(r.rowAt + row.blocks.time.at, row.blocks.time.words); r.moment = t; }
    if (k.band && r.bands !== bandsKey) { row.write(k.band(data, bands) as Record<string, unknown>, words.words, r.rowAt, materialRow, 'band'); words.touch(r.rowAt + row.blocks.band.at, row.blocks.band.words); }
    r.bands = bandsKey;
    return r;
  }

  private pose(r: Resident, t: Moment): void {
    if (!r.joints) return;
    const words = this.pool.words, n = r.joints * JOINT_WORDS;
    r.entry.kind.joints!.at(r.entry.item.data, t, new Float32Array(words.buffer, words.byteOffset + 4 * r.jointsAt, n));
    this.pool.touch(r.jointsAt, n);
  }

  previous(entry: Entry): Entry | undefined { return this.items.get(entry.key)?.entry; }
  regions(key: string) { return this.made.get(key)?.regions; }
  error(key: string) { return this.made.get(key)?.error ?? this.errors.get(key); }
  has(key: string): boolean { return this.made.has(key); }
  /** For something of that size; the largest that uses it in a picture counts. */
  use(key: string, size = 0): MadeAt | null { const m = this.made.get(key); if (m) { m.size = m.last === this.picture ? Math.max(m.size, size) : size; m.last = this.picture; } return m ?? null; }
  /** False: no room, not even that of smaller ones. */
  take(key: string, made: Made, size = 0): boolean {
    if (this.made.has(key)) return true;
    if (made.error) {
      this.errors.set(key, made.error);
      if (this.errors.size > 4096) this.errors.delete(this.errors.keys().next().value!);
    }
    for (;;) {
      const wordsAt = made.words.length ? this.pool.take(made.words.length) : 0, indexAt = wordsAt < 0 ? -1 : made.index.length ? this.pool.take(made.index.length) : 0;
      if (indexAt >= 0) {
        this.pool.put(wordsAt, made.words); this.pool.put(indexAt, made.index);
        this.made.set(key, { parts: made.parts, regions: made.regions, error: made.error, words: made.words.length, wordsAt, index: made.index.length, indexAt, corners: made.corners ?? 0, last: this.picture, size });
        return true;
      }
      if (wordsAt > 0) this.pool.give(wordsAt, made.words.length);
      if (!this.squeeze() && !this.yields(size, made.words.length + made.index.length)) return false;
    }
  }
  /** Lets go of what was drawn longest ago, never of what this picture or the one before draws. False: nothing to let go. */
  private squeeze(): boolean {
    let oldest: (() => void) | null = null, last = this.picture - 1;
    for (const [key, r] of this.items) if (r.last < last) { last = r.last; oldest = () => this.leave(key, r); }
    for (const [key, m] of this.made) if (m.last < last) { last = m.last; oldest = () => this.forgetMade(key, m); }
    oldest?.();
    return !!oldest;
  }
  /** Lets go of the smallest mesh, or where no mesh is smaller of the smallest thing, that is not used in this picture yet. False: nothing is small enough, or all of that together is no room for so many words. `slot`: a place among the things is what is missing. */
  private yields(size: number, words: number, slot = false): boolean {
    const under = SMALLER * size; let room = this.pool.freeWords, mesh: [string, MadeAt] | null = null, thing: [string, Resident] | null = null;
    if (!slot) for (const e of this.made) { const m = e[1]; if (m.last < this.picture && m.size < under) { room += m.words + m.index; if (!mesh || m.size < mesh[1].size) mesh = e; } }
    for (const e of this.items) { const r = e[1]; if (r.last < this.picture && r.size < under) { room += r.pieces * r.pieceWords; if (!thing || r.size < thing[1].size) thing = e; } }
    if (room < words) return false;
    if (mesh) this.forgetMade(...mesh); else if (thing) this.leave(...thing);
    return !!(mesh ?? thing);
  }
  private leave(key: string, r: Resident): void {
    this.items.delete(key); this.slots.push(r.slot);
    this.pool.give(r.rowAt, layoutsOf(r.entry.kind).row.words); if (r.pieces) this.pool.give(r.piecesAt, r.pieces * r.pieceWords);
    if (r.joints) this.pool.give(r.jointsAt, r.joints * JOINT_WORDS);
  }
  private forgetMade(key: string, m: MadeAt): void { this.made.delete(key); this.pool.give(m.wordsAt, m.words); this.pool.give(m.indexAt, m.index); }
  get counts() { return { items: this.items.size, made: this.made.size, words: this.pool.usedWords }; }
}
