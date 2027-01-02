import { STAR_ASTERISK } from '../classes';
import type { DrawingsMeta } from '../variation';

export function starPools(
  meta: DrawingsMeta,
  sprites: boolean,
): { small: number[]; bright: number[] } {
  const kinds = meta.vectors?.sstars?.kind ?? [];
  const small: number[] = [];
  const bright: number[] = [];
  kinds.forEach((k, i) => {
    if (k === 'outline' || (sprites && k === 'burst')) bright.push(i);
    else small.push(k === 'asterisk' ? (i | STAR_ASTERISK) >>> 0 : i);
  });
  return { small, bright };
}
