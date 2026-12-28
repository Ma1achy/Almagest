import { noteFault } from '../../../core/workers/spawn';
import { attempt, attemptAsync } from '../../../core/result';
import { madeBytes } from './buffers';

export interface Note { name: string; bytes: number;   used: number }
export interface Room { get(name: string): Promise<object | undefined>; put(note: Note, made: object): Promise<void>;   touch(name: string, used: number): Promise<void>; drop(names: readonly string[]): Promise<void>; notes(): Promise<Note[]> }

export const MOST_BYTES = 256 * 2 ** 20;

export class Shelf {
  private off = false;
  private writing: Promise<void> = Promise.resolve();
  private used?: number;
  private readonly saving = new Map<string, Promise<void>>();
  constructor(private readonly room: Room, private readonly most = MOST_BYTES, private readonly now?: () => number) {}

  private async nextUse() {
    if (this.now) return this.now();
    if (this.used === undefined) this.used = (await this.room.notes()).reduce((latest, note) => Math.max(latest, note.used), 0);
    return ++this.used;
  }

  async through(name: string, make: () => Promise<object>): Promise<object> {
    const had = await this.take(name);
    if (had) return had;
    const made = await make();
    this.give(name, made);
    return made;
  }
  async take(name: string): Promise<object | undefined> {
    const saving = this.saving.get(name);
    if (saving) await saving;
    const had = await this.look(name);
    if (had) this.later(async () => this.room.touch(name, await this.nextUse()));
    return had;
  }
  give(name: string, made: object): void {
    const bytes = madeBytes(made);
    if (this.off || bytes > this.most / 4) return;
    const copy = attempt(() => structuredClone(made), cause => ({ kind: 'copy', name, cause } as const));
    if (!copy.ok) {
      noteFault('The finished work could not be copied for another visit', name + ' ' + String(copy.error.cause));
      return;
    }
    this.later(async () => this.keep({ name, bytes, used: await this.nextUse() }, copy.value));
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
      const saved = await attemptAsync(f, cause => ({ kind: 'write', cause } as const));
      if (!saved.ok) this.stopWriting(saved.error.cause);
    });
  }

  private stopWriting(cause: unknown) {
    this.off = true;
    noteFault('Finished work cannot be kept for another visit', String(cause));
  }

  private async keep(note: Note, made: object): Promise<void> {
    await this.clear(this.most - note.bytes);
    const saved = await attemptAsync(() => this.room.put(note, made), cause => ({ kind: 'put', cause } as const));
    if (saved.ok) return;
    const { cause } = saved.error;
    if (!(cause instanceof DOMException && cause.name === 'QuotaExceededError')) return this.stopWriting(cause);
    const all = await this.room.notes();
    await this.clear(all.reduce((a, n) => a + n.bytes, 0) / 2);
    noteFault('Storage is full. Clearing older work and trying again.', note.name);
    await this.room.put(note, made);
  }
  private async clear(bytes: number): Promise<void> {
    const all = (await this.room.notes()).sort((a, b) => b.used - a.used || (a.name < b.name ? -1 : 1)), gone: string[] = [];
    let sum = 0; for (const n of all) if ((sum += n.bytes) > bytes) gone.push(n.name);
    if (gone.length) await this.room.drop(gone);
  }
}

let shelf: Shelf | undefined;
export const browserShelf = () => shelf;
export function keepWork(store: Shelf | undefined): void { shelf = store; }
