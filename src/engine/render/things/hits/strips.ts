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

// source: OURS, a page has 96 corners at the least, so that a pass has some forty thousand of them
export const PAGES_PER_PASS = 400;
// source: MEASURED at the meadow, 800 x 500 (31 December 2026), the relief of the ground took 104.6 ms on an M3 at its slowest and 59.7 at another time, in a piece that held 70,000 to 150,000 walks through the boxes of its pages by a count off the page; forty thousand stay under 60 ms by the worse of the two, and the estimate may be low by a half at the horizon
export const WALKS_PER_PASS = 40_000;
const LEAST_WIDE_PX = 128;

export interface Piece extends Strip { readonly share: number }

export function cutToPass(strip: Strip, shareOfPass: (strip: Strip) => number): Piece[] {
  const share = shareOfPass(strip);
  if (share <= 0) return [];
  if (strip.wide < LEAST_WIDE_PX || share <= 1) return [{ ...strip, share }];
  const wide = Math.ceil(strip.wide / 2 / TILE_PX) * TILE_PX;
  return [{ ...strip, wide }, { ...strip, left: strip.left + wide, wide: strip.wide - wide }].flatMap(half => cutToPass(half, shareOfPass));
}

// source: OURS, a pass loads and stores the whole picture, so pieces share one as long as their work together stays within its bound
export function packed<P extends { readonly share: number }>(pieces: readonly P[]): P[][] {
  const passes: P[][] = [];
  let sum = Infinity;
  for (const piece of pieces) {
    sum += piece.share;
    if (sum > 1) { passes.push([]); sum = piece.share; }
    passes.at(-1)!.push(piece);
  }
  return passes;
}
