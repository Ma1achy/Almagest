import list from './page-makers.json';
import { noteFault } from './spawn';

export interface MadeOnPage { readonly what: string; times: number; ms: number; readonly key: string }

const today: ReadonlySet<string> = new Set(list.onThePageToday);
let made: Map<string, MadeOnPage> | undefined;

export function thisIsThePage(): void { made ??= new Map(); }

export function madeHere(what: string, key: string, ms: number): void {
  if (!made) return;
  const had = made.get(what);
  if (had) { had.times++; had.ms += ms; return; }
  made.set(what, { what, key, times: 1, ms });
  if (!today.has(what)) noteFault(`The page itself made the ${what} for ${key.slice(0, 80)}. It belongs in a worker: ask openVisit() or the jobs for it`);
}

export const onThePage = (): readonly MadeOnPage[] => [...made?.values() ?? []].sort((a, b) => b.ms - a.ms);
