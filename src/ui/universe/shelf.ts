import { isUniverse } from '../../core/random/universe';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import { storageFault, type SaveFault } from '../../names/saving/fault';
import { SAVE_FORMAT } from '../../names/saving/format';
import { startOf, type Start } from '../../session/galaxy/start';
import type { SavedWorldView } from '../../session/world-face';
import { commonIn, setCommon, type Settings } from '../../universe/common';
import { readView } from '../saving/left';

export const SHELF = 'almagest.universes';

export interface SaveHeader extends Settings {
  id: number;
  name: string;
  seed: number;
  start: Start;
  last?: SavedWorldView;
}

export function readSaveHeader(raw: unknown): SaveHeader | null {
  if (!raw || typeof raw !== 'object') return null;
  const saved = raw as Partial<SaveHeader>;
  const name = typeof saved.name === 'string' ? saved.name.trim().slice(0, 40) : '';
  if (!name || !isUniverse(saved.seed)) return null;
  const last = readView(saved.last), how: Settings = {};
  setCommon(how, commonIn(saved));
  const id = typeof saved.id === 'number' && Number.isSafeInteger(saved.id) && saved.id > 0 ? saved.id : 0;
  const start = startOf(typeof saved.start === 'string' ? saved.start : null);
  return { id, name, seed: saved.seed, start, ...how, ...(last ? { last } : {}) };
}

interface ShelfEntry { header: SaveHeader; raw: unknown }
interface Shelf { entries: ShelfEntry[]; unread: unknown[] }

export function readShelf(store: Pick<Storage, 'getItem'>): Result<Shelf, SaveFault> {
  const kept = attempt(() => store.getItem(SHELF), storageFault);
  if (!kept.ok) return kept;
  const parsed = attempt(() => JSON.parse(kept.value ?? '[]') as unknown, (): SaveFault => ({ kind: 'damaged list' }));
  if (!parsed.ok) return parsed;
  if (!Array.isArray(parsed.value)) return failed({ kind: 'damaged list' });
  const entries: ShelfEntry[] = [], unread: unknown[] = [];
  for (const raw of parsed.value as unknown[]) {
    const newer = Number((raw as { format?: unknown } | null)?.format) > SAVE_FORMAT;
    const header = newer ? null : readSaveHeader(raw);
    if (header) entries.push({ header, raw }); else unread.push(raw);
  }
  const taken = new Set(entries.map(({ header }) => header.id));
  let next = 1;
  for (const { header } of entries) {
    if (header.id) continue;
    while (taken.has(next)) next++;
    header.id = next;
    taken.add(next);
  }
  return succeeded({ entries, unread });
}
