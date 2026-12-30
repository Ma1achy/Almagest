/**
 * The one spatial lattice (BRICKS.md section 3.1). Level L has cubic cells
 * of edge CLIPMAP_CELL * 2^(1-L) system-local units on the lattice through
 * the system origin. Levels 1..CLIPMAP_DEPTH are the starfield octree's;
 * levels <= 0 extend it upward to the per-system root grid. Ported from
 * arch/dust-volume-noise (a6b15438, 1543e1b3: dust-bricks.ts dbCellSize,
 * dbVoxel, dbRootLevel, DB_LEVEL_BIAS) and camera-starfield.ts (keys).
 */
import * as det from '../../core/math/det';
import { CLIPMAP_CELL, CLIPMAP_DEPTH } from './clipmap';

export const latticeLayout = { VT_INTERIOR: 16, VT_LEVEL_BIAS: 32, VT_ANCHOR_LEVEL: 20 } as const;
export const { VT_INTERIOR, VT_LEVEL_BIAS } = latticeLayout;
export const VT_STORED = VT_INTERIOR + 2;
export const VT_FLAT_Z = 4;
export const VT_FLAT_STORED_Z = VT_FLAT_Z + 2;
export const VT_FLAT_PER_SLOT = 3;
export const VT_LEVEL_MAX = CLIPMAP_DEPTH;

export const binaryLevel = 8, companionRank = 1500;
export const binarySeparationCells = (draw: number) => 0.005 + 0.025 * draw;
export const binaryVerticalScale = 0.3;
// source: the tapered radial support of a camera-starfield level, in cell widths.
export const STELLAR_REACH_CELLS = 1.96;
export const binaryDriftCells = (level: number) => level >= binaryLevel ? binarySeparationCells(1) : 0;

export function vtCellSize(level: number): number {
  return CLIPMAP_CELL * det.two(1 - level);
}

export function vtVoxel(level: number): number {
  return vtCellSize(level) / VT_INTERIOR;
}

export function vtRootLevel(halfXY: number, halfZ = 0): number {
  let level = Math.min(1, 1 - Math.ceil(det.log2(Math.max(halfXY, 1e-9) / (2 * CLIPMAP_CELL))));
  const cells = () => det.whole(2 * Math.ceil(halfXY / vtCellSize(level)), 2) * 2 * Math.ceil(halfZ / vtCellSize(level));
  while (cells() > VT_ROOT_MOST && level > 1 - VT_LEVEL_BIAS) level--;
  return level;
}
export const VT_ROOT_MOST = 4096;

// source: BRICKS.md section 7.2, voxel size at the requested footprint.
export function vtLevel(fp: number, rootLevel: number, maxLevel: number): number {
  const eRoot = vtCellSize(rootLevel);
  const l = rootLevel + det.log2(eRoot / (VT_INTERIOR * Math.max(fp, 1e-30)));
  return Math.min(Math.max(l, rootLevel), maxLevel);
}

export function vtCellIndex(x: number, level: number): number {
  return Math.floor(x / vtCellSize(level));
}

export function hashCellKey(level: number, ix: number, iy: number, iz: number): number {
  const hx = ix + 262144;
  const hy = iy + 262144;
  const hz = iz + 131072;
  let h = (level * 0x9e3779b1) ^ (hx * 0x85ebca6b) ^ (hy * 0xc2b2ae35) ^ (hz * 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function encodeCellKey53(level: number, ix: number, iy: number, iz: number): number {
  const x = ix + 65536, y = iy + 65536, z = iz + 16384;
  if (level >= 0 && level < 16 && x >= 0 && x < 131072 && y >= 0 && y < 131072 && z >= 0 && z < 32768)
    return ((level * 32768 + z) * 131072 + x) * 131072 + y;
  const hi = hashCellKey(level, ix, iy, iz);
  const lo = hashCellKey(level + 16, iz, ix, iy);
  return -(1 + hi * 0x200000 + (lo & 0x1fffff));
}
