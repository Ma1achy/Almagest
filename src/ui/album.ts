/** Pictures kept on this device, and the place each was taken, inside the file itself. */
import type { Picture } from './rows';
import type { SavedView } from './engine';
import type { PersistentGalaxyState } from '../makers/galaxy/types';

const open = () => new Promise<IDBDatabase>((done, fail) => {
  const r = indexedDB.open('almagest', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('pictures', { keyPath: 'id', autoIncrement: true }); };
  r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
});
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((done, fail) => { r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });

export class Album {
  private db = open().catch(() => null);
  private store = async (mode: IDBTransactionMode) => (await this.db)?.transaction('pictures', mode).objectStore('pictures');
  private count = -1;
  async all(): Promise<Picture[]> {
    const s = await this.store('readonly');
    const list = s ? await ask(s.getAll() as IDBRequest<Picture[]>) : [];
    await Promise.all(list.map(p => small(p)));
    return list.sort((a, b) => b.when - a.when);
  }
  async keep(p: Picture): Promise<number> {
    await small(p);
    // Without the database the picture lasts as long as the page.
    const s = await this.store('readwrite').catch(() => undefined);
    if (!s) return this.count--;
    const { small: _drawn, light: _light, missing: _missing, id, ...rest } = p;
    void _drawn; void _light; void _missing;
    try { return Number(await ask(s.add(id > 0 ? { ...rest, id } : rest))); } catch { return this.count--; }
  }
  async drop(id: number) { if (id < 0) return; const s = await this.store('readwrite'); if (s) await ask(s.delete(id)); }
}
async function small(p: Picture) {
  if (p.small) return; if (!p.file) { p.missing = true; return; }
  try {
    const full = await createImageBitmap(p.file), h = 40, w = 64, k = Math.max(w / full.width, h / full.height), c = document.createElement('canvas');
    c.width = w * 2; c.height = h * 2;
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
    x.drawImage(full, w - full.width * k, h - full.height * k, full.width * k * 2, full.height * k * 2);
    full.close(); p.small = c;
    const px = x.getImageData(0, 0, c.width, c.height).data, count = new Array<number>(24).fill(0);
    for (let i = 0; i < px.length; i += 4) count[Math.min(23, Math.floor((.2126 * px[i]! + .7152 * px[i + 1]! + .0722 * px[i + 2]!) / 256 * 24))]!++;
    // The first step holds the black sky; left alone it would flatten all others.
    const top = Math.max(1, ...count.slice(1)); p.light = count.map(n => Math.min(1, n / top));
  } catch { p.missing = true; }
}
/** The name `export.ts` writes the place under. */
export const PLACE_KEY = 'Almagest viewport';
/** The place a PNG was taken, or null. Never more than text and numbers: `restore` checks them. */
export async function readPlace(file: Blob): Promise<SavedView | null> {
  if (file.size > 2 ** 27) return null;
  const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer);
  if (b.length < 20 || v.getUint32(0) !== 0x89504e47) return null;
  for (let i = 8; i + 12 <= b.length;) {
    const n = v.getUint32(i), kind = String.fromCharCode(...b.subarray(i + 4, i + 8));
    if (i + 12 + n > b.length) return null;
    if (kind === 'iTXt' && String.fromCharCode(...b.subarray(i + 8, i + 8 + PLACE_KEY.length)) === PLACE_KEY) {
      try {
        const said = JSON.parse(new TextDecoder().decode(b.subarray(i + 8 + PLACE_KEY.length + 5, i + 8 + n))) as { place?: SavedView; scene?: PersistentGalaxyState };
        if (typeof said.place?.hash === 'string') return { ...said.place, name: String(said.place.name ?? '').slice(0, 60) };
        // A picture without a place of its own, from before there were star systems. What it lacks is filled in before it counts as whole.
        if (said.scene) { const { fillOld } = await import('../engine/old-links'); fillOld(said.scene); return { hash: (await import('../engine/export')).encodeStateToHash(said.scene), moment: '0', name: '', when: 0 }; }
      } catch { return null; }
    }
    i += 12 + n;
  }
  return null;
}
