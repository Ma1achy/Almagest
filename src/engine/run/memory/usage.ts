import { attempt, succeeded } from '../../../core/result';
import { noteFault } from '../../../core/workers/spawn';
import { madeBytes } from './buffers';

export const MOST_BYTES = 256 * 2 ** 20;

// source: a sixteenth of the 4 GB that a page and its workers share, for galaxies, plants, tiles and pages together, where galaxies and plants alone held 230 MB beside the ledger; an eighth of that on a phone
export const memoryBytes = (mobile: boolean) => MOST_BYTES / (mobile ? 8 : 1);
// source: ten minutes, longer than a flight to a star and back; the bytes set the limit before the hour does
export const KEPT_MS = 600_000;

// source: making-ahead, initial coarse reserve and speculative ceiling
const COARSE = .2, GUESSES = .25;

export interface Residence {
  ms?: number;
  bytes?: number;
  coarse?: boolean;
  parent?: string;
  pinned?: boolean;
  chance?: number;
}

interface Entry extends Residence {
  key: string;
  value: object;
  bytes: number;
  usedMs: number;
}

// source: an arrival on the twin (1 January 2027), .3 s of the worker that makes the pictures went into counting what the makers sent it; each maker now tells the bytes of its own
export const toldBytes = new WeakMap<object, number>();

export function pieceBytes(value: object) {
  const bytes = toldBytes.get(value) ?? madeBytes(value);
  // source: the ledger estimates records without buffers by their UTF-16 JSON code units
  return bytes ? succeeded(bytes) : attempt(() => JSON.stringify(value, (_, part: unknown) => typeof part === 'bigint' ? String(part) : part).length * 2, cause => ({ kind: 'size', cause } as const));
}

export class Memory {
  private readonly entries = new Map<string, Entry>();
  private readonly children = new Map<string, number>();
  private returns = 0;
  private held = 0;
  private coarse = 0;
  private guessed = 0;
  private limit: number;
  private expiresMs = Infinity;

  constructor(private readonly limitBytes: number, private readonly ageMs: number, private readonly nowMs: () => number) {
    this.limit = limitBytes;
  }

  static disk(notes: readonly { name: string; used: number; bytes: number; ms?: number; coarse?: boolean }[], limitBytes: number) {
    // source: the shelf counts touches. One pass over the stored pieces halves the chance of another use.
    const latest = notes.reduce((max, n) => Math.max(max, n.used), 0);
    const ledger = new Memory(limitBytes, Math.max(1, notes.length), () => latest);
    for (const note of notes) {
      const entry = { key: note.name, value: note, usedMs: note.used, bytes: note.bytes, ms: note.ms, coarse: note.coarse };
      ledger.entries.set(note.name, entry);
      ledger.account(entry, 1);
    }
    ledger.fit(false, true);
    return notes.filter(note => !ledger.entries.has(note.name)).map(note => note.name);
  }

  get bytes() { return this.held; }
  has(key: string) { return this.entries.has(key); }

  usage() {
    const pinned = new Set<Entry>();
    let pinnedBytes = 0;
    for (const entry of this.entries.values()) if (entry.pinned) {
      let parent: Entry | undefined = entry;
      while (parent && !pinned.has(parent)) {
        pinned.add(parent);
        pinnedBytes += parent.bytes;
        parent = parent.parent === undefined ? undefined : this.entries.get(parent.parent);
      }
    }
    return { returns: this.returns, limitBytes: this.limit, bytes: this.held, pinnedBytes, coarseBytes: this.coarse, guessedBytes: this.guessed };
  }

  clear() {
    this.expiresMs = Infinity;
    this.entries.clear();
    this.children.clear();
    this.returns = this.held = this.coarse = this.guessed = 0;
  }

  private account(entry: Entry, change: 1 | -1) {
    this.held += change * entry.bytes;
    if (entry.coarse) this.coarse += change * entry.bytes;
    if (entry.chance !== undefined) this.guessed += change * entry.bytes;
    if (entry.parent !== undefined) {
      const count = (this.children.get(entry.parent) ?? 0) + change;
      if (count) this.children.set(entry.parent, count);
      else this.children.delete(entry.parent);
    }
  }

  private drop(entry: Entry) {
    this.entries.delete(entry.key);
    this.account(entry, -1);
  }

  private promote(entry: Entry) {
    let next: Entry | undefined = entry;
    while (next && next.chance !== undefined) {
      this.guessed -= next.bytes;
      delete next.chance;
      next = next.parent === undefined ? undefined : this.entries.get(next.parent);
    }
  }

  pin(key: string, pinned: boolean) {
    const entry = this.entries.get(key);
    if (!entry || entry.pinned === pinned) return;
    if (entry.pinned === false && pinned) this.returns++;
    entry.pinned = pinned;
    entry.usedMs = this.nowMs();
    if (pinned) this.promote(entry);
    else {
      this.expiresMs = Math.min(this.expiresMs, entry.usedMs + this.ageMs);
      this.fit();
    }
  }

  get(key: string, used = true): object | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    const now = this.nowMs();
    if (now - entry.usedMs > this.ageMs && !entry.pinned && !this.children.has(key) && !this.reserved(entry)) {
      this.drop(entry);
      return;
    }
    if (used) {
      this.promote(entry);
      entry.usedMs = now;
      this.entries.delete(key);
      this.entries.set(key, entry);
    }
    return entry.value;
  }

  put(key: string, value: object, facts: Residence = {}) {
    const size = facts.bytes === undefined ? pieceBytes(value) : succeeded(facts.bytes);
    if (!size.ok) {
      noteFault('This result cannot be sized. It will be made again.', String(size.error.cause));
      return;
    }
    const old = this.entries.get(key);
    if (old && old.value === value && old.pinned === false && facts.pinned) this.returns++;
    if (old) this.drop(old);
    const entry = { ...facts, key, value, bytes: size.value + key.length * 2, usedMs: this.nowMs() };
    if (!entry.pinned) this.expiresMs = Math.min(this.expiresMs, entry.usedMs + this.ageMs);
    if (entry.pinned || this.children.has(key) && [...this.entries.values()].some(child =>
      child.parent === key && child.chance === undefined)) delete entry.chance;
    this.entries.set(key, entry);
    this.account(entry, 1);
    const parent = entry.parent === undefined ? undefined : this.entries.get(entry.parent);
    if (entry.chance === undefined && parent) this.promote(parent);
    this.fit();
  }

  trim() {
    const now = this.nowMs();
    if (now <= this.expiresMs) return;
    const oldest = now - this.ageMs;
    let changed: boolean;
    do {
      changed = false;
      this.expiresMs = Infinity;
      for (const entry of this.entries.values()) {
        if (entry.pinned || this.children.has(entry.key) || this.reserved(entry)) continue;
        if (entry.usedMs >= oldest) {
          this.expiresMs = Math.min(this.expiresMs, entry.usedMs + this.ageMs);
          continue;
        }
        this.drop(entry);
        changed = true;
      }
    } while (changed);
    this.fit();
  }

  pressure() { this.limit = this.limitBytes / 2; this.background(); }
  restore() { this.limit = this.limitBytes; }
  background() { this.fit(true, true); }

  private reserved(entry: Entry) {
    return entry.coarse && entry.chance === undefined
      && this.coarse - entry.bytes < this.limit * COARSE && entry.bytes <= this.limit;
  }

  private fit(background = false, batch = false) {
    const ceiling = background ? 0 : this.limit * GUESSES;
    const now = this.nowMs();
    const excess = () => this.guessed > ceiling || this.held > this.limit || background;
    while (excess()) {
      const candidates: { entry: Entry; value: number }[] = [];
      let least = Infinity;
      for (const entry of this.entries.values()) {
        if (entry.pinned || this.children.has(entry.key)) continue;
        if (this.guessed > ceiling && entry.chance === undefined) continue;
        if (this.reserved(entry)) continue;
        // source: making-ahead, expected remake time per byte with exponential decay
        const age = (now - entry.usedMs) / this.ageMs;
        const value = (entry.ms ?? 1) * (entry.chance ?? 1) * 2 ** -age / entry.bytes;
        if (batch) candidates.push({ entry, value });
        else if (value < least) { candidates[0] = { entry, value }; least = value; }
      }
      if (!candidates.length) break;
      if (batch) candidates.sort((a, b) => a.value - b.value);
      for (const { entry } of candidates) {
        if (!excess()) return;
        if (this.reserved(entry)) continue;
        this.drop(entry);
      }
    }
  }
}
