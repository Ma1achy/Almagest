import { noteFault } from '../../../core/workers/spawn';
import { attempt, attemptAsync, unhandled } from '../../../core/result';
import { Memory, MOST_BYTES, pieceBytes, type Residence } from './usage';
export { MOST_BYTES };

export interface Cost extends Pick<Residence, 'ms' | 'coarse'> { ofView?: boolean }
export interface Note extends Cost { name: string; bytes: number; used: number }
export interface Room { get(name: string): Promise<object | undefined>; put(note: Note, made: object): Promise<void>;   touch(name: string, used: number): Promise<void>; drop(names: readonly string[]): Promise<void>; notes(): Promise<Note[]> }


export type ShelfFault = { kind: 'absent' } | { kind: 'full'; name: string } | { kind: 'denied' | 'blocked' | 'unreadable' | 'unwritable' | 'unsized' | 'uncopied'; cause: unknown };

export function saysOfShelf(fault: ShelfFault): string {
  switch (fault.kind) {
    case 'absent': return 'This browser has no store for finished work. It will be made again at the next visit.';
    case 'denied': return 'This browser cannot keep finished work for another visit';
    case 'blocked': return 'The store of finished work is held by another page. Work will be made again.';
    case 'unreadable': return 'Saved work cannot be read. It will be made again.';
    case 'unwritable': return 'Finished work cannot be kept for another visit';
    case 'full': return 'Storage is full. Clearing older work and trying again.';
    case 'unsized': return 'This result cannot be sized for disk. It will be made again.';
    case 'uncopied': return 'The finished work could not be copied for another visit';
    default: return unhandled(fault);
  }
}
const detailOf = (fault: ShelfFault) => 'cause' in fault ? String(fault.cause) : 'name' in fault ? fault.name : '';
export const noteShelf = (fault: ShelfFault) => { noteFault(saysOfShelf(fault), detailOf(fault)); };

export type WorkShelf = Pick<Shelf, 'through' | 'take' | 'give'>;
export interface PageShelf extends WorkShelf { share(port: MessagePort, lost: (why: string) => void): void }

// source: a quarter of what a browser still gives, so that saves and films keep room; without a figure the least that a private window gives
const SHARE = 1 / 4;
const LARGEST_BYTES = 2 ** 30;
export const roomBytes = (freeBytes: number | undefined) => freeBytes === undefined ? MOST_BYTES : Math.min(LARGEST_BYTES, Math.floor(freeBytes * SHARE));

// source: ESTIMATE, room for some ten views of a star, which pass with the eye; they push out only each other, and never a land
const VIEWS_SHARE = 1 / 16;

export class BlockedStore extends Error {}

export class Shelf {
  private off = false;
  exclusive?: (write: () => Promise<void>) => Promise<void>;
  onFault = noteShelf;
  private writing: Promise<void> = Promise.resolve();
  private used?: number;
  private readonly saving = new Map<string, Promise<void>>();
  constructor(private readonly room: Room, private readonly most = MOST_BYTES, private readonly now?: () => number) {}

  private mostOf({ ofView }: Cost) { return ofView ? this.most * VIEWS_SHARE : this.most; }

  private async nextUse() {
    if (this.now) return this.now();
    if (this.exclusive || this.used === undefined) this.used = (await this.room.notes()).reduce((latest, note) => Math.max(latest, note.used), 0);
    return ++this.used;
  }

  async through(name: string, make: () => Promise<object>, cost?: (made: object) => Cost): Promise<object> {
    const had = await this.take(name);
    if (had) return had;
    const made = await make();
    this.give(name, made, cost?.(made));
    return made;
  }
  async take(name: string): Promise<object | undefined> {
    const saving = this.saving.get(name);
    if (saving) await saving;
    const had = await this.look(name);
    if (had) this.later(async () => this.room.touch(name, await this.nextUse()));
    return had;
  }
  give(name: string, made: object, cost?: Cost): void {
    if (this.off) return;
    const size = pieceBytes(made);
    if (!size.ok) {
      this.onFault({ kind: 'unsized', cause: size.error.cause });
      return;
    }
    const bytes = size.value;
    if (bytes > this.mostOf(cost ?? {}) / 4) return;
    const copy = attempt(() => structuredClone(made), cause => ({ kind: 'copy', name, cause } as const));
    if (!copy.ok) {
      this.onFault({ kind: 'uncopied', cause: name + ' ' + String(copy.error.cause) });
      return;
    }
    this.later(async () => this.keep({ ...cost, name, bytes, used: await this.nextUse() }, copy.value));
    const saved = this.writing;
    this.saving.set(name, saved);
    this.writing = saved.then(() => { if (this.saving.get(name) === saved) this.saving.delete(name); });
  }
  settled(): Promise<void> { return this.writing; }

  private async look(name: string): Promise<object | undefined> {
    if (this.off) return;
    const read = await attemptAsync(() => this.room.get(name), cause => ({ kind: 'read', name, cause } as const));
    if (read.ok) return read.value;
    this.off = true;
    this.onFault(read.error.cause instanceof BlockedStore ? { kind: 'blocked', cause: name } : { kind: 'unreadable', cause: name + ' ' + String(read.error.cause) });
  }

  private later(f: () => Promise<void>): void {
    this.writing = this.writing.then(async () => {
      if (this.off) return;
      const saved = await attemptAsync(() => this.exclusive ? this.exclusive(f) : f(), cause => ({ kind: 'write', cause } as const));
      if (!saved.ok) this.stopWriting(saved.error.cause);
    });
  }

  private stopWriting(cause: unknown) {
    this.off = true;
    this.onFault({ kind: 'unwritable', cause });
  }

  private async keep(note: Note, made: object): Promise<void> {
    const notes = (await this.room.notes()).filter(item => item.name !== note.name);
    const gone = Memory.disk([...notes.filter(({ ofView }) => !ofView === !note.ofView), note], this.mostOf(note));
    if (gone.includes(note.name)) return;
    if (gone.length) await this.room.drop(gone);
    const saved = await attemptAsync(() => this.room.put(note, made), cause => ({ kind: 'put', cause } as const));
    if (saved.ok) return;
    const { cause } = saved.error;
    if (!(cause instanceof DOMException && cause.name === 'QuotaExceededError')) return this.stopWriting(cause);
    const all = await this.room.notes();
    const discard = Memory.disk(all, all.reduce((a, n) => a + n.bytes, 0) / 2);
    if (discard.length) await this.room.drop(discard);
    this.onFault({ kind: 'full', name: note.name });
    await this.room.put(note, made);
  }
}

let shelf: PageShelf | undefined;
export const browserShelf = () => shelf;
export function keepWork(store: PageShelf | undefined): void { shelf = store; }
