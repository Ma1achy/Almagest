import { USUAL_UNIVERSE } from '../core/random/universe';
import { succeeded, type Result } from '../core/result';
import { startOf } from '../universe/starts';
import type { Destination } from '../session/workers/address';
import { FIRST_LAWS, HOME_SYSTEM_KEY } from '../universe/address/home';
import { commonIn } from '../universe/common';
import { readLeft, type Left } from '../ui/saving/left';
import { readShelf, type SaveHeader } from '../ui/universe/shelf';
import type { SaveFault } from '../names/saving/fault';
import { howOf, type NoSetting } from './settings';

interface OpeningSaves {
  left: Left | null;
  of(id: number): SaveHeader | undefined;
}

export function openingSaves(search: string, store?: Pick<Storage, 'getItem'>): { shelf: OpeningSaves; fault?: SaveFault } {
  const left = search ? null : readLeft(store);
  const id = search ? Number(new URLSearchParams(search).get('save')) : left?.made || Number(new URLSearchParams(left?.view.hash).get('save'));
  const saved = store && id && readShelf(store);
  const headers = saved && saved.ok ? saved.value.entries.map(({ header }) => header) : [];
  const shelf = { left, of: (id: number) => headers.find(header => header.id === id) };
  return saved && !saved.ok ? { shelf, fault: saved.error } : { shelf };
}

export function saveFor(query: URLSearchParams, shelf: OpeningSaves) {
  const id = Number(query.get('save'));
  return id > 0 ? shelf.of(id) : undefined;
}

export const FIRST_PLACE = HOME_SYSTEM_KEY + '>Earth';
export const opensFirst = (query: URLSearchParams): boolean => !['seed', 'at', 'how', 'start', 'save'].some(key => query.has(key));

export const arrivesHome = (query: URLSearchParams): boolean => opensFirst(query) || query.get('home') === '1';

export function worldDestination(query: URLSearchParams, shelf: OpeningSaves): Result<Destination, NoSetting> {
  const made = saveFor(query, shelf), at = query.get('at');
  if (made) return succeeded({ at, seed: made.seed, start: made.start, how: commonIn(made) });
  const how = howOf(query.get('how'));
  if (!how.ok) return how;
  const seed = query.has('seed') ? Number(query.get('seed')) : USUAL_UNIVERSE;
  if (opensFirst(query)) return succeeded({ at, seed, start: startOf(null), how: commonIn(FIRST_LAWS), goal: FIRST_PLACE });
  return succeeded({ at, seed, start: startOf(query.get('start')), how: how.value });
}

const VIEW = ['at', 'time', 'eye'] as const;

export function worldQuery(search: string, shelf: OpeningSaves): URLSearchParams {
  const left = search ? null : shelf.left;
  const query = new URLSearchParams(left?.view.hash ?? search);
  if (left?.made && shelf.of(left.made)) query.set('save', String(left.made));
  const made = saveFor(query, shelf);
  if (made?.last && !VIEW.some(key => query.has(key))) {
    const saved = new URLSearchParams(made.last.hash);
    for (const key of VIEW) {
      const value = saved.get(key);
      if (value !== null) query.set(key, value);
    }
  }
  return query;
}
