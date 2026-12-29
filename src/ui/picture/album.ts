import { attempt, failed, succeeded, type Result } from '../../core/result';
import { readDoor, readDoorLink } from '../../names/picture/doors/codec';
import { decodeBase64 } from '../../names/picture/doors/save-place';
import { DESIGNS, type Design } from '../../names/print/index';
import type { UniverseSave } from '../../names/saving/write';
import { validMoment } from '../../universe/time/clock';
import { zip, type Packed } from './zip';

export const ALBUM_KEY = 'almagest.pictures';
export const MOST_PICTURES = 200;

export interface AlbumEntry {
  readonly id: number;
  readonly name: string;
  readonly place: string;
  readonly seed: number;
  readonly moment: string;
  readonly date: string;
  readonly changesCount: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly whenMs: number;
  readonly link: string;
  readonly design?: Design;
  readonly pngBase64?: string;
}

export type AlbumFault =
  | { readonly kind: 'storage full'; readonly message: string }
  | { readonly kind: 'storage refused'; readonly message: string }
  | { readonly kind: 'damaged album'; readonly message: string }
  | { readonly kind: 'no such picture'; readonly id: number; readonly message: string }
  | { readonly kind: 'album full'; readonly message: string }
  | { readonly kind: 'invalid name'; readonly message: string }
  | { readonly kind: 'no image data'; readonly id: number; readonly message: string }
  | { readonly kind: 'door unreadable'; readonly message: string };

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function storageFault(thrown: unknown): AlbumFault {
  if (thrown && typeof thrown === 'object' && 'name' in thrown && thrown.name === 'QuotaExceededError') {
    return { kind: 'storage full', message: 'Browser storage is full. Delete older pictures or export the album first' };
  }
  return { kind: 'storage refused', message: 'Browser storage is unavailable for the album' };
}

function readEntry(raw: unknown): AlbumEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Partial<AlbumEntry>;
  if (!Number.isSafeInteger(item.id) || item.id! < 1) return null;
  if (typeof item.name !== 'string' || !item.name.trim()) return null;
  if (typeof item.place !== 'string') return null;
  if (!Number.isSafeInteger(item.seed) || item.seed! < 1) return null;
  if (!validMoment(item.moment)) return null;
  if (typeof item.date !== 'string') return null;
  if (!Number.isSafeInteger(item.changesCount) || item.changesCount! < 0) return null;
  if (!Number.isSafeInteger(item.widthPx) || item.widthPx! < 1) return null;
  if (!Number.isSafeInteger(item.heightPx) || item.heightPx! < 1) return null;
  if (!Number.isFinite(item.whenMs)) return null;
  if (typeof item.link !== 'string' || !item.link) return null;
  const design = typeof item.design === 'string' && Object.hasOwn(DESIGNS, item.design) ? item.design as Design : undefined;
  const pngBase64 = typeof item.pngBase64 === 'string' && item.pngBase64.length > 0 ? item.pngBase64 : undefined;
  return {
    id: item.id!,
    name: item.name.trim().slice(0, 40),
    place: item.place,
    seed: item.seed!,
    moment: item.moment,
    date: item.date,
    changesCount: item.changesCount!,
    widthPx: item.widthPx!,
    heightPx: item.heightPx!,
    whenMs: item.whenMs!,
    link: item.link,
    ...(design ? { design } : {}),
    ...(pngBase64 ? { pngBase64 } : {}),
  };
}

function safeFileName(entry: AlbumEntry): string {
  const stem = entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'picture';
  return `${String(entry.id).padStart(3, '0')}-${stem}-${entry.date.replace(/[^0-9A-Za-z-]+/g, '')}.png`;
}

export class PictureAlbum {
  private entries: AlbumEntry[] = [];
  fault?: AlbumFault;

  constructor(private readonly store?: Store) {
    if (!store) return;
    const raw = attempt(() => store.getItem(ALBUM_KEY), storageFault);
    if (!raw.ok) { this.fault = raw.error; return; }
    if (raw.value === null) return;
    const parsed = attempt(() => JSON.parse(raw.value!) as unknown, (): AlbumFault => ({ kind: 'damaged album', message: 'The picture album could not be read' }));
    if (!parsed.ok || !Array.isArray(parsed.value)) {
      this.fault = parsed.ok ? { kind: 'damaged album', message: 'The picture album list is damaged' } : parsed.error;
      return;
    }
    this.entries = parsed.value.slice(0, MOST_PICTURES).map(readEntry).filter((item): item is AlbumEntry => item !== null);
  }

  get list(): readonly AlbumEntry[] { return this.entries; }
  get full(): boolean { return this.entries.length >= MOST_PICTURES; }

  private nextId(): number {
    let highest = 0;
    for (const entry of this.entries) if (entry.id > highest) highest = entry.id;
    return highest + 1;
  }

  private persist(next: AlbumEntry[]): Result<void, AlbumFault> {
    if (!this.store) {
      this.entries = next;
      return succeeded(undefined);
    }
    const saved = attempt(() => this.store!.setItem(ALBUM_KEY, JSON.stringify(next)), storageFault);
    if (!saved.ok) {
      this.fault = saved.error;
      return saved;
    }
    this.entries = next;
    this.fault = undefined;
    return succeeded(undefined);
  }

  add(input: Omit<AlbumEntry, 'id'>): Result<AlbumEntry, AlbumFault> {
    if (this.full) return failed({ kind: 'album full', message: 'The album is full. Delete a picture first' });
    const entry: AlbumEntry = {
      ...input,
      id: this.nextId(),
      name: input.name.trim().slice(0, 40) || 'Picture',
    };
    const saved = this.persist([entry, ...this.entries]);
    return saved.ok ? succeeded(entry) : saved;
  }

  of(id: number): AlbumEntry | undefined { return this.entries.find(entry => entry.id === id); }

  rename(id: number, name: string): Result<AlbumEntry, AlbumFault> {
    const trimmed = name.trim().slice(0, 40);
    if (!trimmed) return failed({ kind: 'invalid name', message: 'Give a non-empty picture name' });
    const existing = this.of(id);
    if (!existing) return failed({ kind: 'no such picture', id, message: `No picture ${id} in the album` });
    const updated: AlbumEntry = { ...existing, name: trimmed };
    const saved = this.persist(this.entries.map(entry => entry.id === id ? updated : entry));
    return saved.ok ? succeeded(updated) : saved;
  }

  drop(id: number): Result<void, AlbumFault> {
    if (!this.of(id)) return failed({ kind: 'no such picture', id, message: `No picture ${id} in the album` });
    return this.persist(this.entries.filter(entry => entry.id !== id));
  }

  pngOf(id: number): Result<Uint8Array, AlbumFault> {
    const entry = this.of(id);
    if (!entry) return failed({ kind: 'no such picture', id, message: `No picture ${id} in the album` });
    if (!entry.pngBase64) return failed({ kind: 'no image data', id, message: 'This album entry only keeps its link' });
    const bytes = decodeBase64(entry.pngBase64);
    return bytes.ok ? bytes : failed({ kind: 'door unreadable', message: bytes.error.message });
  }

  async saveOf(id: number): Promise<Result<UniverseSave, AlbumFault>> {
    const entry = this.of(id);
    if (!entry) return failed({ kind: 'no such picture', id, message: `No picture ${id} in the album` });
    if (entry.pngBase64) {
      const bytes = decodeBase64(entry.pngBase64);
      if (bytes.ok) {
        const read = await readDoor(bytes.value);
        if (read.ok) return succeeded(read.value.save);
      }
    }
    const linked = readDoorLink(entry.link);
    return linked.ok ? succeeded(linked.value.save) : failed({ kind: 'door unreadable', message: linked.error.message });
  }

  async exportZip(ids?: readonly number[]): Promise<Result<Blob, AlbumFault>> {
    const chosen = ids ? this.entries.filter(entry => ids.includes(entry.id)) : this.entries;
    const files: Packed[] = [];
    for (const entry of chosen) {
      if (!entry.pngBase64) continue;
      const bytes = decodeBase64(entry.pngBase64);
      if (!bytes.ok) return failed({ kind: 'door unreadable', message: bytes.error.message });
      files.push({ name: safeFileName(entry), file: new Blob([bytes.value.slice()], { type: 'image/png' }) });
    }
    if (!files.length) return failed({ kind: 'no image data', id: 0, message: 'There are no PNG pictures in the album to export' });
    const archive = await zip(files);
    return archive.ok ? archive : failed({ kind: 'door unreadable', message: 'Could not pack the album archive' });
  }
}
