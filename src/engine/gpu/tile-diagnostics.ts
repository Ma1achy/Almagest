import { MAX_PRIMS_PER_TILE } from '../../generated/abi';

/** Count shortfalls per tile so an extra write elsewhere cannot hide a missing pair. */
export function summariseTiles(counts: Uint32Array, written: Uint32Array, offsets: Uint32Array) {
  let maxTileDemand = 0;
  let requestedPairs = 0;
  let rejectedPairs = 0;
  let excessPairs = 0;
  let overflowTiles = 0;
  let spillTiles = 0;
  let mergePasses = 0;
  for (let t = 0; t < written.length; t++) {
    const demand = counts[2 * t]! + counts[2 * t + 1]!;
    const spill = offsets[t] === 0xffffffff;
    requestedPairs += demand;
    maxTileDemand = Math.max(maxTileDemand, demand);
    rejectedPairs += Math.max(0, demand - written[t]!);
    excessPairs += Math.max(0, written[t]! - demand);
    if (demand > MAX_PRIMS_PER_TILE) overflowTiles++;
    if (spill) spillTiles++;
    for (let width = spill ? SPILL_RUN_SIZE : MAX_PRIMS_PER_TILE; width < demand; width *= 2) {
      mergePasses++;
    }
  }
  return {
    maxTileDemand,
    requestedPairs,
    rejectedPairs,
    excessPairs,
    overflowTiles,
    spillTiles,
    mergePasses,
  };
}

// Leave half the guaranteed workgroup memory for the fused raster cache.
export const SPILL_RUN_SIZE = MAX_PRIMS_PER_TILE / 2;
