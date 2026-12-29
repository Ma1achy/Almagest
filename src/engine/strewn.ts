/**
 * Broken stones lying about on the ground, of every size: which places of a cell hold one, and how it lies. One lattice for all who show them. Near the eye a
 * stone is a body (kinds/loose-stones), farther off a bump of the ground (photometric/body/land/fine.ts), and under a texel its share of the colour.
 */
import { octave } from '../makers/land/planet-land/rocks';
import { randF32 } from '../core/rng';
import { direction } from '../core/cube';
import type { Cell } from './kind';

/** Number 0 to 1 for thing `n` of a cell and a question about it. */
export type Chance = (n: number, question: number) => number;
/** Of one kind in one cell of a world: the numbers a kind is given as `ctx.chance`. */
export function chanceIn(id: string, worldSeed: number, cell: Pick<Cell, 'at' | 'level' | 'layer'>): { seed: number; chance: Chance } {
  const name = [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261), [face, i, j] = cell.at;
  // Cell, thing and question each have their own word; the kind's name goes into the seed.
  const seed = (Math.imul(worldSeed, 2654435761) ^ name) >>> 0, where = Math.floor(randF32(seed, (cell.layer ?? 0) * 256 + face * 32 + cell.level, i, j) * 2 ** 24);
  return { seed, chance: (n, question) => randF32(where, 4096 + question, n, face) };
}

/** Cells are so many to a side of a face that one is about as wide as asked in the middle of a face. */
export const cellLevel = (radiusM: number, cellM: number): number => Math.min(24, Math.max(0, Math.round(Math.log2(2 * radiusM / cellM))));

export const STONES = 'loose-stones';
/** Widths of the largest of each size, m, each half of the one before. The first `BODIES` are drawn as bodies near the eye; the others belong to the ground. */
export const WIDTHS = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.015625] as const, BODIES = 6;
/** In widths: how wide a cell is. */
export const CELL = 128;
/** A lattice cell for each stone that might be there, in widths; the mean area of a stone, in squares of the widest: ground-close place.rs. */
export const LATTICE = 0.95, AREA = 0.36;
/** Blocks to a side of a cell: each has one share of stones, and as a patch of bodies a level of its own. */
export const BLOCKS = 8;

/** Share of the ground under stones between half of `d` and `d` wide (counts from landers on Mars: Golombek and Rapp 1997). `k`: share under all of them. */
export const share = (d: number, k: number): number => octave(k, d);
// source: Golombek and Rapp (1997), same cumulative distribution as share. The final bin starts below the smallest body.
export function stoneShares(k: number): [number, number, number, number] {
  if (k <= 0) return [0, 0, 0, 0];
  const over = (widthM: number) => k * Math.exp(-(1.79 + .152 / k) * widthM);
  const blocks = over(2), stones = over(.5), bodies = over(WIDTHS[BODIES]);
  return [blocks, stones - blocks, bodies - stones, k - bodies];
}

/** From smooth ground to the rubble about a young crater. */
export const covered = (broken: number) => 0.02 + 0.18 * broken;
/** Chance that a place of the lattice holds a stone, where stones of all sizes cover the share `k`. */
export const chanceOf = (d: number, k: number) => share(d, Math.min(k, 0.5)) * LATTICE * LATTICE / AREA;

/** Places of the lattice along each side of a cell, whole numbers to a block. */
export function lattice(cell: Pick<Cell, 'at' | 'level'>, radiusM: number, d: number): [number, number] {
  const n = 2 ** cell.level, at = (u: number, v: number) => direction(cell.at[0], 2 * (cell.at[1] + u) / n - 1, 2 * (cell.at[2] + v) / n - 1), m = at(0.5, 0.5);
  const wide = (u: number, v: number) => { const p = at(u, v); return Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) * 2 * radiusM; };
  return [wide(1, 0.5), wide(0.5, 1)].map(w => BLOCKS * Math.max(1, Math.round(w / (LATTICE * d * BLOCKS)))) as [number, number];
}

/** Half of the mean stone's three axes, in its own width (kinds/loose-stones/shape.ts). */
export const HALF = [0.5, 0.36, 0.26] as const;
/** How stone `n` lies: its width, how high its middle is over the ground, m, and which way its long axis points. */
export function lying(chance: Chance, n: number, d: number): { sizeM: number; upM: number; yaw: number } {
  const sizeM = d * (0.5 + 0.5 * chance(n, 3));
  // Its lowest third is in the ground: the drawn ground may be coarser than the one it was laid on.
  return { sizeM, upM: HALF[2] * sizeM * (1 - 2 * (0.2 + 0.3 * chance(n, 6))), yaw: 2 * Math.PI * chance(n, 7) };
}
