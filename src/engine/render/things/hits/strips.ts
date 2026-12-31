import type { RowChunk } from '../../picture/work-bounds';

// source: MEASURED at 960 x 600 (31 December 2026), 61,440 pixels of the ridges of Europa through the law of their place took 105 ms on an M3 before a standing eye, and 21 while it was busy; half of them stay near 53 at the slowest seen
export const GROUND_PIXELS_PER_PASS = 32_768;
// source: Apple, Metal Feature Set Tables, a render pass is worked off in tiles of at least sixteen pixels a side
const TILE_PX = 16;

export function groundStrips(width: number, height: number): RowChunk[] {
  const rows = Math.max(TILE_PX, Math.floor(GROUND_PIXELS_PER_PASS / width / TILE_PX) * TILE_PX);
  return Array.from({ length: Math.ceil(height / rows) }, (_, i) => ({ rowStart: i * rows, rowCount: Math.min(rows, height - i * rows) }));
}
