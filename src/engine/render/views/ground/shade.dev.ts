import { NO_PAGE, type GroundPicture } from './picture.dev';

export interface ShadedPicture extends GroundPicture { readonly shadedBy: Int32Array }
export interface ShadeSources {
  readonly shaded: number;
  readonly byLevels: Readonly<Record<string, number>>;
  readonly tooWide: number;
  readonly withoutRelief: number;
  readonly worst: readonly { readonly pixel: number; readonly seen: string; readonly by: string; readonly levelsWider: number; readonly relief: boolean; readonly pixels: number }[];
}
// source: engine/run/level/texels.ts, a page stands from 1.2 pixels a texel to twice as many, so sound ground beside it is one level wider at most
const MOST_WIDER = 1;

export function shadeSources({ page, shadedBy, pages }: ShadedPicture): ShadeSources {
  const byLevels: Record<string, number> = {}, pairs = new Map<string, { pixel: number; seen: string; by: string; levelsWider: number; relief: boolean; pixels: number }>();
  let shaded = 0, tooWide = 0, withoutRelief = 0;
  for (let n = 0; n < page.length; n++) {
    if (page[n] === NO_PAGE || shadedBy[n] === NO_PAGE) continue;
    const seen = pages[page[n]!]!, by = pages[shadedBy[n]!]!, levelsWider = seen.level - by.level, relief = by.relief !== false;
    shaded++;
    byLevels[levelsWider] = (byLevels[levelsWider] ?? 0) + 1;
    if (levelsWider > MOST_WIDER) tooWide++;
    if (!relief) withoutRelief++;
    if (levelsWider <= MOST_WIDER && relief) continue;
    const key = seen.address + ' ' + by.address, pair = pairs.get(key);
    if (pair) pair.pixels++;
    else pairs.set(key, { pixel: n, seen: seen.address, by: by.address, levelsWider, relief, pixels: 1 });
  }
  return { shaded, byLevels, tooWide, withoutRelief, worst: [...pairs.values()].sort((a, b) => b.pixels - a.pixels) };
}
