import { noteFault } from '../../../core/workers/spawn';
import { attempt, attemptAsync } from '../../../core/result';
import { Memory, MOST_BYTES, pieceBytes, type Residence } from './usage';
export { MOST_BYTES };

export type Cost = Pick<Residence, 'ms' | 'coarse'>;
export interface Note extends Cost { name: string; bytes: number; used: number }
export interface Room { get(name: string): Promise<object | undefined>; put(note: Note, made: object): Promise<void>;   touch(name: string, used: number): Promise<void>; drop(names: readonly string[]): Promise<void>; notes(): Promise<Note[]> }


export class Shelf {
  private off = false;
  exclusive?: (write: () => Promise<void>) => Promise<void>;
  private writing: Promise<void> = Promise.resolve();
  private used?: number;
  private readonly saving = new Map<string, Promise<void>>();
  constructor(private readonly room: Room, private readonly most = MOST_BYTES, private readonly now?: () => number) {}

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
      noteFault('This result cannot be sized for disk. It will be made again.', String(size.error.cause));
      return;
    }
    const bytes = size.value;
    if (bytes > this.most / 4) return;
    const copy = attempt(() => structuredClone(made), cause => ({ kind: 'copy', name, cause } as const));
    if (!copy.ok) {
      noteFault('The finished work could not be copied for another visit', name + ' ' + String(copy.error.cause));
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
    noteFault('Saved work cannot be read. It will be made again.', name + ' ' + String(read.error.cause));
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
    noteFault('Finished work cannot be kept for another visit', String(cause));
  }

  private async keep(note: Note, made: object): Promise<void> {
    const notes = (await this.room.notes()).filter(item => item.name !== note.name);
    const gone = Memory.disk([...notes, note], this.most);
    if (gone.includes(note.name)) return;
    if (gone.length) await this.room.drop(gone);
    const saved = await attemptAsync(() => this.room.put(note, made), cause => ({ kind: 'put', cause } as const));
    if (saved.ok) return;
    const { cause } = saved.error;
    if (!(cause instanceof DOMException && cause.name === 'QuotaExceededError')) return this.stopWriting(cause);
    const all = await this.room.notes();
    const discard = Memory.disk(all, all.reduce((a, n) => a + n.bytes, 0) / 2);
    if (discard.length) await this.room.drop(discard);
    noteFault('Storage is full. Clearing older work and trying again.', note.name);
    await this.room.put(note, made);
  }
}

let shelf: Shelf | undefined;
export const browserShelf = () => shelf;
export function keepWork(store: Shelf | undefined): void { shelf = store; }
