/**
 * The one spatial lattice (BRICKS.md section 3.1). Level L has cubic cells
 * of edge CLIPMAP_CELL * 2^(1-L) system-local units on the lattice through
 * the system origin. Levels 1..CLIPMAP_DEPTH are the starfield octree's;
 * levels <= 0 extend it upward to the per-system root grid. Ported from
 * arch/dust-volume-noise (a6b15438, 1543e1b3: dust-bricks.ts dbCellSize,
 * dbVoxel, dbRootLevel, DB_LEVEL_BIAS) and camera-starfield.ts (keys).
 */
import { CLIPMAP_CELL, CLIPMAP_DEPTH } from '../engine/config';

/** Interior voxels per brick side. */
export const VT_INTERIOR = 16;
/** Stored texels per full brick side (one apron texel each side). */
export const VT_STORED = VT_INTERIOR + 2;
/** Interior z samples of a flat (sheet-factored) brick, and its stored depth. */
export const VT_FLAT_Z = 4;
export const VT_FLAT_STORED_Z = VT_FLAT_Z + 2;
/** Flat bricks per full atlas slot (stacked along z). */
export const VT_FLAT_PER_SLOT = 3;
/** Levels are stored biased in VtNode.cell.w (low 8 bits). */
export const VT_LEVEL_BIAS = 32;
/** Deepest content level (desktop budget; phones use 9 via the budget table). */
export const VT_LEVEL_MAX = CLIPMAP_DEPTH;

export const binaryLevel = 8, companionRank = 1500;
export const binarySeparationCells = (draw: number) => 0.005 + 0.025 * draw;
export const binaryVerticalScale = 0.3;
// Companions can be 0.03 cells outside their primary's cell. Include
// that reach in the broad phase while keeping the 1.96 radial taper.
export const cellReach = (level: number) => level >= binaryLevel ? 1.99 : 1.96;

/** Cell edge of lattice level L, system-local units. */
export function vtCellSize(level: number): number {
  return CLIPMAP_CELL * 2 ** (1 - level);
}

/** Voxel edge of a full brick at level L. */
export function vtVoxel(level: number): number {
  return vtCellSize(level) / VT_INTERIOR;
}

/**
 * Root level of a system of half extent halfXY: about four cells across,
 * so the always-resident root grid is a few dozen nodes. Never finer than 1.
 * A box far taller than wide takes coarser cells, down to VT_ROOT_MOST of them.
 */
export function vtRootLevel(halfXY: number, halfZ = 0): number {
  let level = Math.min(1, 1 - Math.ceil(Math.log2(Math.max(halfXY, 1e-9) / (2 * CLIPMAP_CELL))));
  const cells = () => (2 * Math.ceil(halfXY / vtCellSize(level))) ** 2 * 2 * Math.ceil(halfZ / vtCellSize(level));
  while (cells() > VT_ROOT_MOST && level > 1 - VT_LEVEL_BIAS) level--;
  return level;
}
/** Most cells of a galaxy's root grid. */
export const VT_ROOT_MOST = 4096;

/**
 * Fractional read level for a footprint (local units): the level whose
 * voxel equals fp, clamped to [root, maxLevel]. Reading floor() of it gives
 * a voxel in [fp, 2 fp) (section 7.2). Twin of vt_level in vt-traverse.wgsl.
 */
export function vtLevel(fp: number, rootLevel: number, maxLevel: number): number {
  const eRoot = vtCellSize(rootLevel);
  const l = rootLevel + Math.log2(eRoot / (VT_INTERIOR * Math.max(fp, 1e-30)));
  return Math.min(Math.max(l, rootLevel), maxLevel);
}

/** Lattice index of the level-L cell holding coordinate x (one axis). */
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

// The finest cells can be more than 65536 indices apart within one
// disc. Never fold them onto each other by truncating the coordinates.
// The common case packs exactly (4+17+17+15 bits). Outlying halo cells
// use a separate negative key space with two independently mixed words.
export function encodeCellKey53(level: number, ix: number, iy: number, iz: number): number {
  const x = ix + 65536, y = iy + 65536, z = iz + 16384;
  if (level >= 0 && level < 16 && x >= 0 && x < 131072 && y >= 0 && y < 131072 && z >= 0 && z < 32768)
    return ((level * 32768 + z) * 131072 + x) * 131072 + y;
  const hi = hashCellKey(level, ix, iy, iz);
  const lo = hashCellKey(level + 16, iz, ix, iy);
  return -(1 + hi * 0x200000 + (lo & 0x1fffff));
}
