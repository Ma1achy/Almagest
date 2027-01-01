import { broken } from '../core/result';
import type { Wish } from './interface';

export const STARTS = {
  spiral: { id: 0, kinds: ['spiral', 'barred spiral'], logStars: [10.3, 11.2], satellite: false },
  barred: { id: 1, kinds: ['barred spiral'], logStars: [10.2, 11.3] },
  elliptical: { id: 2, kinds: ['elliptical'], logStars: [10.8, 12.2] },
  cluster: { id: 3, kinds: ['elliptical'], logHost: [14.3, 15.6], logStars: [11, 12.6], satellite: false },
  void: { id: 4, density: [0, .3], logStars: [9.5, 11], satellite: false },
} as const satisfies Record<string, { readonly id: number } & { readonly [K in keyof Wish]: Wish[K] extends (infer T)[] | undefined ? readonly T[] : Wish[K] }>;

export type Start = keyof typeof STARTS;

export function checkStartIds(entries: Readonly<Record<string, { readonly id: number }>>): ReadonlyMap<number, string> {
  const byId = new Map<number, string>();
  for (const [key, { id }] of Object.entries(entries)) {
    if (!Number.isInteger(id) || id < 0 || id > 255) broken(`start ${key} has an invalid id ${id}`);
    const existing = byId.get(id);
    if (existing !== undefined) broken(`start ${key} duplicates id ${id} of ${existing}`);
    byId.set(id, key);
  }
  return byId;
}

const START_BY_ID = checkStartIds(STARTS) as ReadonlyMap<number, Start>;
export const startById = (id: number): Start | undefined => START_BY_ID.get(id);
export const isStart = (value: unknown): value is Start => typeof value === 'string' && Object.hasOwn(STARTS, value);
export const startOf = (value: string | null): Start => isStart(value) ? value : 'spiral';
