import type { RowChunk } from '../../picture/work-bounds';

// source: MEASURED at 960 x 600 (31 December 2026), 61,440 pixels of the ridges of Europa through the law of their place took 105 ms on an M3 before a standing eye, and 21 while it was busy; half of them stay near 53 at the slowest seen
export const GROUND_PIXELS_PER_PASS = 32_768;
// source: Apple, Metal Feature Set Tables, a render pass is worked off in tiles of at least sixteen pixels a side
const TILE_PX = 16;

// source: OURS, a piece of the picture that one pass draws
export interface Strip extends RowChunk { readonly left: number; readonly wide: number }

export function groundStrips(width: number, height: number): Strip[] {
  const rows = Math.max(TILE_PX, Math.floor(GROUND_PIXELS_PER_PASS / width / TILE_PX) * TILE_PX);
  return Array.from({ length: Math.ceil(height / rows) }, (_, i) => ({ rowStart: i * rows, rowCount: Math.min(rows, height - i * rows), left: 0, wide: width }));
}

// source: ESTIMATE, MEASURED on the meadow (31 December 2026): 996 pages seen edge on in the strip of its horizon ask 339,194 walks through their boxes, 26 to 67 in the strips below at most 102,000
export const PAGES_PER_PASS = 400;
const LEAST_WIDE_PX = 128;

export function cutByPages(strip: Strip, pagesIn: (strip: Strip) => number): Strip[] {
  if (strip.wide < 2 * LEAST_WIDE_PX || pagesIn(strip) <= PAGES_PER_PASS) return [strip];
  const wide = Math.ceil(strip.wide / 2 / TILE_PX) * TILE_PX;
  return [{ ...strip, wide }, { ...strip, left: strip.left + wide, wide: strip.wide - wide }].flatMap(half => cutByPages(half, pagesIn));
}
