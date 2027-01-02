import type { Left } from '../ui/saving/left';

const VIEW = ['at', 'time', 'eye'] as const;
const lawsOf = (query: URLSearchParams) => (query.get('how') ?? '').split(',').sort().join();
const startIn = (query: URLSearchParams) => query.get('start') ?? 'spiral';

// source: OURS, a page that is loaded again stands where its visitor was, so the place it was left at comes before the one its address names. It is fetched by such a page alone, for the first load has no room
export function placeAgain(query: URLSearchParams, left: Left | null): URLSearchParams {
  if (!left) return query;
  const kept = new URLSearchParams(left.view.hash);
  const same = !query.has('seed') ? !!left.made && left.made === Number(query.get('save')) :
    query.get('seed') === kept.get('seed') && lawsOf(query) === lawsOf(kept) && startIn(query) === startIn(kept);
  if (!same) return query;
  const again = new URLSearchParams(query);
  again.delete('home');
  if (left.made) again.set('save', String(left.made)); else again.delete('save');
  for (const key of VIEW) {
    const value = kept.get(key);
    if (value === null) again.delete(key); else again.set(key, value);
  }
  return again;
}
