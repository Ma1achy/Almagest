import type { Asked, Open } from '../search/tagged';
import { FAMILIES, TAGS, groupOf } from '../universe/tags';
import type { Sift, Word } from './sift';
import type { Chip, Sort } from './tag-draw';

export const TAG_SIFT_WORDS: readonly Word[] = TAGS.map(t => ({ id: t.id, name: t.word, of: groupOf(t), ...t.also?.length ? { also: t.also.join(' ') } : {} }));
export const askedOf = (s: Sift): Asked => ({ tags: s.chips.map(c => ({ id: c.word.id, ...c.not ? { not: true } : {} })) });
const counted = (n: number, open: Open) => open.more ? 'many' : String(n);
export function offered(s: Sift, open: Open, most = 8): Chip[] {
  const meant = new Set(s.meant().map(w => w.id)), by = new Map(TAG_SIFT_WORDS.map(w => [w.id, w]));
  return open.tags.filter(t => t.count > 0 && !s.has(t.id) && !s.isNot(t.id) && by.has(t.id)).sort((a, b) => Number(meant.has(b.id)) - Number(meant.has(a.id)) || b.count - a.count).slice(0, most)
    .map(t => ({ id: t.id, name: by.get(t.id)!.name, count: counted(t.count, open) }));
}
export function sortsOf(s: Sift, open: Open | null): Sort[] {
  const count = new Map(open?.tags.map(t => [t.id, t.count]) ?? []);
  return FAMILIES.map(f => ({ name: f.word, chips: TAGS.filter(t => t.family === f.id).map((t): Chip => ({ id: t.id, name: t.word, on: s.has(t.id), not: s.isNot(t.id), ...open && count.has(t.id) ? { count: counted(count.get(t.id)!, open) } : {} })) }));
}
