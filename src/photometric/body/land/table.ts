/**
 * Where the pages of all grounds are in one store of fixed size: a hashed table from a page's name to its slot, as body/land.wgsl
 * reads it. It is an index only and decides nothing: which pages are wanted is said from outside (choose.ts; later the scene's tree).
 * A page is here only with all its coarser ones, so a place always has ground, and the six pages of a whole ball never leave.
 * Pages come in and go out over FADE seconds, and one that is read is never taken.
 */
import { DEEPEST } from './cube';

export interface PageName { ball: number; face: number; level: number; i: number; j: number }
export const BALLS = 256;
/** Places in the table, at least four for each page: the shader's LAND_TABLE. */
export const ENTRIES = 16384;
/** Places looked at for one name, and seconds a page takes to come or go. The shader's PROBES and FADE. */
export const PROBES = 16, FADE = 0.4;
const NONE = -1;

/** Ball, face and level in 16 bits; the head's upper half has the fifth substance. */
export const nameWord = (n: PageName) => n.ball | n.face << 8 | n.level << 11;
export function hashName(word: number, i: number, j: number): number {
  let h = Math.imul(word, 0x9e3779b1) ^ Math.imul(i, 0x85ebca6b) ^ Math.imul(j, 0xc2b2ae35);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return (h ^ h >>> 15) >>> 0;
}

export class PageTable {
  /** Slot + 1 in the low half and the hash's high half; 0: empty. */
  readonly entries: Uint32Array<ArrayBuffer>;
  /** By slot: the name's three words, coarser page's slot, finer ones here, picture that last wanted it. */
  readonly names: Uint32Array; private readonly up: Int32Array; private readonly kids: Uint8Array; readonly wanted: Float64Array;
  /** By slot: when it began to come (above 0) or to go (below 0), s; the shader's Head.since. */
  readonly since: Float32Array;
  private readonly free: number[] = [];
  /** Pages that may go in this picture, the first to go last. */
  private idle: { picture: number; slots: number[] } = { picture: -1, slots: [] };
  /** Entries and slots whose words on the graphics card are old. */
  readonly dirty = new Set<number>(); readonly turned = new Set<number>();
  used = 0;
  /** Pages of each level here, for all balls. */
  readonly byLevel = new Uint32Array(DEEPEST + 1);
  /** Pages taken before they had gone out, and names for which the table had no place: both mean the store is too small. */
  readonly faults = { taken: 0, refused: 0 };
  /** Clock, s. It starts at 1 so that 0 is never a time. */
  now = 1;

  /** Slots there is room for now, of all that there may ever be. */
  limit = 0;
  constructor(readonly capacity: number, limit = capacity) {
    if (capacity > ENTRIES / 4) throw new RangeError(`The table has room for ${ENTRIES / 4} pages`);
    this.entries = new Uint32Array(ENTRIES);
    this.names = new Uint32Array(3 * capacity); this.up = new Int32Array(capacity).fill(NONE); this.kids = new Uint8Array(capacity);
    this.wanted = new Float64Array(capacity); this.since = new Float32Array(capacity);
    this.grow(limit);
  }
  /** Room for this many. */
  grow(limit: number): void {
    const fresh: number[] = [];
    for (let k = Math.min(limit, this.capacity) - 1; k >= this.limit; k--) fresh.push(k);
    this.free.unshift(...fresh); this.limit = Math.max(this.limit, Math.min(limit, this.capacity));
  }

  find(n: PageName): number { const at = this.place(n); return at < 0 ? NONE : (this.entries[at]! & 0xffff) - 1; }
  private place({ ball, face, level, i, j }: PageName): number {
    const word = ball | face << 8 | level << 11, h = hashName(word, i, j), mask = this.entries.length - 1;
    for (let k = 0; k < PROBES; k++) {
      const at = h + k & mask, e = this.entries[at]!, o = 3 * ((e & 0xffff) - 1);
      if (!e) return NONE;
      if (e >>> 16 === h >>> 16 && this.names[o] === word && this.names[o + 1] === i && this.names[o + 2] === j) return at;
    }
    return NONE;
  }
  nameOf(slot: number): PageName {
    const w = this.names[3 * slot]!;
    return { ball: w & 255, face: w >>> 8 & 7, level: w >>> 11, i: this.names[3 * slot + 1]!, j: this.names[3 * slot + 2]! };
  }
  /** The nearest coarser page, which is always here. */
  above(slot: number): number { return this.up[slot]!; }

  /** Share of a page that is shown over its coarser one. */
  shown(slot: number): number {
    const s = this.since[slot]!, t = Math.min(Math.max((this.now - Math.abs(s)) / FADE, 0), 1);
    return s < 0 ? 1 - t : t;
  }
  /** Turn a page to coming or going from the share it shows now. */
  private turn(slot: number, coming: boolean): void {
    if (this.since[slot]! > 0 === coming) return;
    const w = this.shown(slot);
    this.since[slot] = coming ? Math.max(this.now - FADE * w, 1e-6) : -Math.max(this.now - FADE * (1 - w), 1e-6);
    this.turned.add(slot);
  }
  /** A picture reads this page. */
  want(slot: number, picture: number): void { this.wanted[slot] = picture; if (this.since[slot]! < 0) this.turn(slot, true); }

  /** After a cut nothing is under way: what is coming is here, and what goes shows no more. */
  settle(): void {
    for (const s of this.slots()) if (this.shown(s) !== Number(this.since[s]! > 0)) { this.since[s] = this.since[s]! > 0 ? 1e-6 : -1e-6; this.turned.add(s); }
  }

  /** A slot for a page, or -1: its coarser page is not here, or every page here is wanted by this picture. `settled`: shown at once. */
  take(n: PageName, picture: number, settled = false): number {
    const old = this.find(n);
    if (old >= 0) { this.want(old, picture); return old; }
    const up = n.level ? this.find({ ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 }) : NONE;
    if (n.level && up < 0) return NONE;
    // Its coarser page must not leave to make room for it.
    if (up >= 0) this.want(up, picture);
    if (!this.free.length) {
      if (this.idle.picture !== picture) this.idle = { picture, slots: this.leaves(picture).reverse() };
      let worst: number | undefined;
      do worst = this.idle.slots.pop(); while (worst !== undefined && (this.kids[worst] || this.up[worst]! < 0 || this.wanted[worst]! >= picture));
      if (worst === undefined) return NONE;
      if (this.shown(worst) > 0) this.faults.taken++;
      const parent = this.up[worst]!;
      this.drop(worst);
      if (parent >= 0 && !this.kids[parent] && this.up[parent]! >= 0 && this.wanted[parent]! < picture) this.idle.slots.unshift(parent);
    }
    const word = nameWord(n), h = hashName(word, n.i, n.j), mask = this.entries.length - 1;
    let at = NONE;
    for (let k = 0; k < PROBES && at < 0; k++) if (!this.entries[h + k & mask]) at = h + k & mask;
    if (at < 0) { this.faults.refused++; return NONE; }
    const slot = this.free.pop()!;
    this.entries[at] = (h & 0xffff0000 | slot + 1) >>> 0; this.dirty.add(at);
    this.names.set([word, n.i, n.j], 3 * slot);
    this.up[slot] = up; this.kids[slot] = 0; this.wanted[slot] = picture;
    this.since[slot] = settled || !n.level ? 1e-6 : this.now; this.turned.delete(slot);
    if (up >= 0) this.kids[up]!++;
    this.used++; this.byLevel[n.level]!++;
    return slot;
  }

  /** Pages with no finer one here that this picture does not want, longest unwanted first; a whole ball's never. */
  private leaves(picture: number): number[] {
    const out: number[] = [];
    for (let at = 0; at < this.entries.length; at++) {
      const s = (this.entries[at]! & 0xffff) - 1;
      if (s >= 0 && !this.kids[s] && this.up[s]! >= 0 && this.wanted[s]! < picture) out.push(s);
    }
    return out.sort((a, b) => this.wanted[a]! - this.wanted[b]! || (this.names[3 * b]! >>> 11) - (this.names[3 * a]! >>> 11) || a - b);
  }
  /** Keep `spare` slots empty ahead of need: the longest unwanted pages go out, and leave once nothing shows them. True while any page is between. */
  tend(picture: number, spare: number): boolean {
    let moving = false, going = 0;
    const gone: number[] = [];
    for (let at = 0; at < this.entries.length; at++) {
      const s = (this.entries[at]! & 0xffff) - 1;
      if (s < 0) continue;
      const w = this.shown(s);
      if (this.since[s]! < 0) { going++; if (w <= 0 && !this.kids[s]) gone.push(s); }
      if (this.since[s]! < 0 ? w > 0 : w < 1) moving = true;
    }
    for (const s of gone) this.drop(s);
    let short = spare - this.free.length - (going - gone.length);
    if (short > 0) for (const s of this.leaves(picture)) { if (this.since[s]! < 0) continue; this.turn(s, false); moving = true; if (--short === 0) break; }
    return moving;
  }

  /** All pages of a ball, when it leaves the scene. */
  dropBall(ball: number): void {
    const all = this.slots().filter(s => (this.names[3 * s]! & 255) === ball).sort((a, b) => (this.names[3 * b]! >>> 11) - (this.names[3 * a]! >>> 11));
    for (const s of all) this.drop(s);
  }
  slots(): number[] { const out: number[] = []; for (const e of this.entries) if (e) out.push((e & 0xffff) - 1); return out; }

  private drop(slot: number): void {
    let at = this.place(this.nameOf(slot));
    const mask = this.entries.length - 1;
    this.entries[at] = 0; this.dirty.add(at);
    // What lay behind it in its run moves up, so that a search may end at the first empty place.
    for (let k = at + 1 & mask; this.entries[k]; k = k + 1 & mask) {
      const o = 3 * ((this.entries[k]! & 0xffff) - 1), home = hashName(this.names[o]!, this.names[o + 1]!, this.names[o + 2]!) & mask;
      if ((k - home & mask) >= (k - at & mask)) { this.entries[at] = this.entries[k]!; this.entries[k] = 0; this.dirty.add(at); this.dirty.add(k); at = k; }
    }
    if (this.up[slot]! >= 0) this.kids[this.up[slot]!]!--;
    this.byLevel[this.names[3 * slot]! >>> 11]!--;
    this.up[slot] = NONE; this.free.push(slot); this.used--; this.turned.delete(slot);
  }
}
