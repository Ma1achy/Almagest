import { randF32 } from '../../core/random/rng';
import { direction } from '../../core/math/cube';
import type { Cell } from './kind';

/** Number 0 to 1 for thing `n` of a cell and a question about it. */
export type Chance = (n: number, question: number) => number;
export function chanceIn(id: string, worldSeed: number, cell: Pick<Cell, 'at' | 'level' | 'layer'>): { seed: number; chance: Chance } {
  const name = [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261), [face, i, j] = cell.at;
  const seed = (Math.imul(worldSeed, 2654435761) ^ name) >>> 0, where = Math.floor(randF32(seed, (cell.layer ?? 0) * 256 + face * 32 + cell.level, i, j) * 2 ** 24);
  return { seed, chance: (n, question) => randF32(where, 4096 + question, n, face) };
}

export const cellLevel = (radiusM: number, cellM: number): number => Math.min(24, Math.max(0, Math.round(Math.log2(2 * radiusM / cellM))));

export const STONES = 'loose-stones';
/** Widths of the largest of each size, m, each half of the one before. The first `BODIES` are drawn as bodies near the eye; the others belong to the ground. */
export const WIDTHS = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.015625] as const, BODIES = 6;
/** In widths: how wide a cell is. */
export const CELL = 128;
// source: ground-close place.rs (in widths)
export const LATTICE = 0.95, AREA = 0.36;
export const BLOCKS = 8;

/** Share of the ground under stones between half of `d` and `d` wide (counts from landers on Mars: Golombek and Rapp 1997). `k`: share under all of them. */
export const share = (d: number, k: number): number => { if (k < 1e-4) return 0; const q = 1.79 + 0.152 / k; return k * (Math.exp(-q * d / 2) - Math.exp(-q * d)); };
export const covered = (broken: number) => 0.02 + 0.18 * broken;
export const chanceOf = (d: number, k: number) => share(d, Math.min(k, 0.5)) * LATTICE * LATTICE / AREA;

export function lattice(cell: Pick<Cell, 'at' | 'level'>, radiusM: number, d: number): [number, number] {
  const n = 2 ** cell.level, at = (u: number, v: number) => direction(cell.at[0], 2 * (cell.at[1] + u) / n - 1, 2 * (cell.at[2] + v) / n - 1), m = at(0.5, 0.5);
  const wide = (u: number, v: number) => { const p = at(u, v); return Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) * 2 * radiusM; };
  return [wide(1, 0.5), wide(0.5, 1)].map(w => BLOCKS * Math.max(1, Math.round(w / (LATTICE * d * BLOCKS)))) as [number, number];
}

export const HALF = [0.5, 0.36, 0.26] as const;
export function lying(chance: Chance, n: number, d: number): { sizeM: number; upM: number; yaw: number } {
  const sizeM = d * (0.5 + 0.5 * chance(n, 3));
  return { sizeM, upM: HALF[2] * sizeM * (1 - 2 * (0.2 + 0.3 * chance(n, 6))), yaw: 2 * Math.PI * chance(n, 7) };
}
