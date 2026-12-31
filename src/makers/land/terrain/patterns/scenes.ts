import type { Land } from './render.ts';
import { CLOSE } from './lands/close.ts';
import { SPRINGS } from './lands/springs.ts';
import { SPRINGS2 } from './lands/hydrothermal.ts';
import { DRY } from './lands/dry.ts';
import { WET } from './lands/wet.ts';
import { SEA } from './lands/sea.ts';
import { WORLDS } from './lands/worlds.ts';
import { COUNTRY } from './lands/country.ts';

export interface MapCache<T> { get(): T; clear(): void }

export function mapCache<T>(build: () => T): MapCache<T> {
  let held: T | null = null;
  return { get: () => (held ??= build()), clear: () => { held = null; } };
}

export interface Entry { cache?: { clear(): void }; make(): Land }
export const LANDS: Record<string, Entry> = { ...CLOSE, ...SPRINGS, ...SPRINGS2, ...DRY, ...WET, ...SEA, ...WORLDS, ...COUNTRY };
