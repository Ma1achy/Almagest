// Tiles of the web kept in the browser between visits, so that the second look at a sky does not make them again.
// Under the name of the build that made them: another build may make other tiles. No answer from the store is an error to anyone.
const BASE = 'almagest-universe', ROOM = 'tiles';

function open(): Promise<IDBDatabase | null> {
  return new Promise(done => {
    if (typeof indexedDB === 'undefined') return done(null);
    try {
      const ask = indexedDB.open(BASE, 1);
      ask.onupgradeneeded = () => ask.result.createObjectStore(ROOM);
      ask.onsuccess = () => done(ask.result); ask.onerror = ask.onblocked = () => done(null);
    } catch { done(null); }
  });
}
/** What was kept under a name, or null. */
export async function recall(name: string): Promise<ArrayBuffer | null> {
  const db = await open();
  if (!db) return null;
  return new Promise(done => {
    const close = (v: unknown) => { db.close(); done(v instanceof ArrayBuffer ? v : null); };
    try { const q = db.transaction(ROOM).objectStore(ROOM).get(name); q.onsuccess = () => close(q.result); q.onerror = () => close(null); } catch { close(null); }
  });
}
/** Keeps it, and drops what other builds left (names that do not begin with `own`). */
export async function keep(name: string, data: ArrayBuffer, own: string): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise(done => {
    const close = (ok: boolean) => { db.close(); done(ok); };
    try {
      const t = db.transaction(ROOM, 'readwrite'), s = t.objectStore(ROOM), all = s.getAllKeys();
      all.onsuccess = () => { for (const k of all.result) if (!String(k).startsWith(own)) s.delete(k); s.put(data, name); };
      t.oncomplete = () => close(true); t.onerror = t.onabort = () => close(false);
    } catch { close(false); }
  });
}
