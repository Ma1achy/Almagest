import { BoundedMap } from '../../core/memory/cache';
import type { CatalogueCauses } from './cosmology';
import type { HostTile } from './hosts';
import { catalogueKey } from './key';

export interface HostsNote { readonly seed: number; readonly causes?: CatalogueCauses; readonly tile: HostTile }
// source: OURS, more hosts than a visit tells of before a hand opens its first catalogue
const HOSTS_KEPT = 64;
const waiting = new BoundedMap<string, { readonly of: string; readonly tile: HostTile }>(HOSTS_KEPT);

// source: a build of 2 January 2027, each hand that was told of a galaxy fetched the whole catalogue for it, 1.5 MB, whether it ever read one or not
export function takeHosts({ seed, causes, tile }: HostsNote): void {
  const of = catalogueKey(seed, causes);
  waiting.set([of, tile.level, ...tile.cell].join('/'), { of, tile });
}
export function hostsTold(of: string): HostTile[] {
  const tiles: HostTile[] = [];
  for (const [name, told] of [...waiting]) if (told.of === of) { tiles.push(told.tile); waiting.delete(name); }
  return tiles;
}
