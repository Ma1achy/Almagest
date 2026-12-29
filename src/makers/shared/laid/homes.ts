import type { KeptPlaceSummary, LaidHome } from './gives';
import { homeStar } from './place';
import { HOME_GALAXY_KEY } from './real-sky';
import { KEPT_HOMES } from './kept';

const elsewhere = import.meta.glob<readonly LaidHome[]>('../../../*/*/laid-homes.ts', { eager: true, import: 'default' });

export const HOMES: readonly LaidHome[] = [...KEPT_HOMES, ...Object.keys(elsewhere).sort().flatMap(path => elsewhere[path]!)];

export interface Placed { readonly summary: KeptPlaceSummary; readonly home: LaidHome }

const held = new Map<number, ReadonlyMap<string, Placed>>();
function placedIn(universe: number): ReadonlyMap<string, Placed> {
  let all = held.get(universe);
  if (!all) {
    all = new Map(HOMES.map(home => {
      const { id, name, kind, credit } = home, address = homeStar(HOME_GALAXY_KEY, universe, id);
      return [address, { home, summary: { id, name, kind, address, status: 'laid' as const, ...credit ? { credit } : {} } }];
    }));
    held.clear();
    held.set(universe, all);
  }
  return all;
}

export const keptPlaces = (universe: number): readonly KeptPlaceSummary[] => [...placedIn(universe).values()].map(p => p.summary);

export function keptAt(universe: number, address: string): Placed | undefined {
  const all = placedIn(universe);
  return all.get(address) ?? [...all.values()].find(p => `kept:${p.summary.id}` === address);
}
