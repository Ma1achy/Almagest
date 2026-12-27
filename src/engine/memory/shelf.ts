import { madeBytes } from './buffers';

export interface Note { name: string; bytes: number;   used: number }
export interface Room { get(name: string): Promise<object | undefined>; put(note: Note, made: object): Promise<void>;   touch(name: string, used: number): Promise<void>; drop(names: readonly string[]): Promise<void>; notes(): Promise<Note[]> }

export const MOST_BYTES = 256 * 2 ** 20;
const PATIENCE_MS = 1500;

export class Shelf {
  private off = false;
  private writing: Promise<void> = Promise.resolve();
  constructor(private readonly room: Room, private readonly most = MOST_BYTES, private readonly now = () => Date.now()) {}

  async through(name: string, make: () => Promise<object>): Promise<object> {
    const had = await this.take(name);
    if (had) return had;
    const made = await make();
    this.give(name, made);
    return made;
  }
  async take(name: string): Promise<object | undefined> {
    const had = await this.look(name);
    if (had) this.later(() => this.room.touch(name, this.now()));
    return had;
  }
  give(name: string, made: object): void {
    const bytes = madeBytes(made);
    if (this.off || bytes > this.most / 4) return;
    let copy: object;
    try { copy = structuredClone(made); } catch { return; }
    this.later(() => this.keep({ name, bytes, used: this.now() }, copy));
  }
  settled(): Promise<void> { return this.writing; }

  private look(name: string): Promise<object | undefined> {
    if (this.off) return Promise.resolve(undefined);
    return new Promise(done => {
      const late = setTimeout(() => { this.off = true; done(undefined); }, PATIENCE_MS);
      this.room.get(name).then(x => { clearTimeout(late); done(x); }, () => { clearTimeout(late); this.off = true; done(undefined); });
    });
  }
  private later(f: () => Promise<void>): void { this.writing = this.writing.then(() => this.off ? undefined : f()).catch(() => { this.off = true; }); }
  private async keep(note: Note, made: object): Promise<void> {
    await this.clear(this.most - note.bytes);
    try { await this.room.put(note, made); } catch { const all = await this.room.notes(); await this.clear(all.reduce((a, n) => a + n.bytes, 0) / 2); await this.room.put(note, made); }
  }
  private async clear(bytes: number): Promise<void> {
    const all = (await this.room.notes()).sort((a, b) => b.used - a.used || (a.name < b.name ? -1 : 1)), gone: string[] = [];
    let sum = 0; for (const n of all) if ((sum += n.bytes) > bytes) gone.push(n.name);
    if (gone.length) await this.room.drop(gone);
  }
}

const BASE = 'almagest-made', MADE = 'made', NOTES = 'notes';
let own: Room | undefined;
export const browserShelf = (): Shelf | undefined => typeof indexedDB === 'undefined' ? undefined : new Shelf(own ??= browserRoom());
function browserRoom(): Room {
  let opened: Promise<IDBDatabase> | undefined;
  const base = () => opened ??= new Promise<IDBDatabase>((yes, no) => {
    const ask = indexedDB.open(BASE, 1);
    ask.onupgradeneeded = () => { ask.result.createObjectStore(MADE); ask.result.createObjectStore(NOTES, { keyPath: 'name' }); };
    ask.onsuccess = () => { ask.result.onversionchange = () => ask.result.close(); yes(ask.result); }; ask.onerror = () => no(ask.error); ask.onblocked = () => no(new Error('The store is held by another page'));
  });
  const asked = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const write = async (f: (made: IDBObjectStore, notes: IDBObjectStore) => void) => {
    const t = (await base()).transaction([MADE, NOTES], 'readwrite');
    await new Promise<void>((yes, no) => { t.oncomplete = () => yes(); t.onerror = t.onabort = () => no(t.error ?? new Error('Not written')); f(t.objectStore(MADE), t.objectStore(NOTES)); });
  };
  return {
    get: async name => asked((await base()).transaction(MADE).objectStore(MADE).get(name) as IDBRequest<object | undefined>),
    put: (note, made) => write((m, n) => { m.put(made, note.name); n.put(note); }),
    touch: (name, used) => write((_, n) => { const r = n.get(name) as IDBRequest<Note | undefined>; r.onsuccess = () => { if (r.result) n.put({ ...r.result, used }); }; }),
    drop: names => write((m, n) => { for (const x of names) { m.delete(x); n.delete(x); } }),
    notes: async () => asked((await base()).transaction(NOTES).objectStore(NOTES).getAll() as IDBRequest<Note[]>),
  };
}
