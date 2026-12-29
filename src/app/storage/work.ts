import { attempt, succeeded, type Result } from '../../core/result';
import { Shelf, type Note, type Room } from '../../engine/run/memory/shelf';

const BASE = 'almagest-made', MADE = 'made', NOTES = 'notes';
export function workStore(browser: Pick<typeof globalThis, 'indexedDB'>): Result<Shelf | undefined, { kind: 'denied'; cause: unknown }> {
  const factory = attempt(() => browser.indexedDB, cause => ({ kind: 'denied', cause } as const));
  if (!factory.ok) return factory;
  return succeeded(factory.value && new Shelf(browserRoom(factory.value)));
}

function browserRoom(factory: IDBFactory): Room {
  let opened: Promise<IDBDatabase> | undefined;
  const base = () => opened ??= new Promise<IDBDatabase>((yes, no) => {
    const ask = factory.open(BASE, 1);
    ask.onupgradeneeded = () => { ask.result.createObjectStore(MADE); ask.result.createObjectStore(NOTES, { keyPath: 'name' }); };
    let blocked = false;
    ask.onsuccess = () => {
      if (blocked) { ask.result.close(); return; }
      ask.result.onversionchange = () => { ask.result.close(); opened = undefined; };
      yes(ask.result);
    };
    ask.onerror = () => no(ask.error);
    ask.onblocked = () => { blocked = true; no(new Error('The store is held by another page')); };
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
