import type { FlatSpace } from '../../debug-picture/scene';
import type { SolidItem } from '../scene';

export interface Seen {
  readonly items: ReadonlyMap<string, SolidItem>;
  readonly ready?: readonly SolidItem[];
  readonly spaces?: readonly FlatSpace[];
  readonly sky?: ReadonlyMap<string, unknown>;
}
export interface Lacking { readonly what: 'items' | 'rows' | 'space' | 'near space' | 'daylight'; readonly count: number; readonly of: number; readonly frames: readonly string[] }

export function lackingOf({ items, ready, spaces, sky }: Seen): Lacking[] {
  const of = items.size, all = [...items.values()], out: Lacking[] = [];
  if (!of) return [{ what: 'items', count: 0, of, frames: [] }];
  const put = (what: Lacking['what'], without: readonly SolidItem[]) => { if (without.length) out.push({ what, count: without.length, of, frames: [...new Set(without.map(item => item.frame))] }); };
  if (ready) { const here = new Set(ready.map(({ key }) => key)); put('rows', all.filter(({ key }) => !here.has(key))); }
  if (spaces) {
    const known = new Set(spaces.map(({ frame }) => frame.id)), near = new Set(spaces.flatMap(({ frame, cell }) => cell.some(Boolean) ? [] : [frame.id]));
    put('space', all.filter(({ frame }) => !known.has(frame)));
    put('near space', all.filter(({ frame }) => known.has(frame) && !near.has(frame)));
  }
  if (sky) put('daylight', all.filter(({ frame }) => !sky.has(frame)));
  return out;
}
