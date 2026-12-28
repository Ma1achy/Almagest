import * as det from '../../core/math/det';
import { byName, childOf, inSpace, wideChild } from '../../core/random/chain';
import type { Address } from '../interface';
import { binaryLevel, binarySeparationCells, binaryVerticalScale, companionRank, hashCellKey, vtCellSize } from '../web/lattice';
import { CLIPMAP_DEPTH } from '../web/clipmap';

export interface SceneAt { scene: string; seed: number }
export type GalaxyAt = Address | SceneAt;

export type StarPlace = readonly [level: number, x: number, y: number, z: number, n: number];
const LISTS = [200000, 400000, 500000] as const, LOOSE = 3;
const RANKS = 228;
export const DEAD = 4096;
export const isPlace = (p: unknown): p is StarPlace => Array.isArray(p) && p.length === 5 && p.every(Number.isSafeInteger) && p[0] >= 0 && p[0] <= CLIPMAP_DEPTH && p[4] >= 0 && p[4] < 4294967296 && (p[0] > 0 || p[1] >= 0 && p[1] <= LOOSE && p[2] >= 0 && p[2] < 256 && p[3] === 0);

function born(universe: number, g: GalaxyAt): [parent: number, index: number] {
  const all = childOf(universe, 'universe');
  if (!('cell' in g)) return [byName(all, 'galaxy', g.scene), g.seed];
  return g.path.slice(1).reduce<[number, number]>(([p, i], s) => [childOf(p, 'galaxy', i), s], [inSpace(all, 'group', g.level, g.cell[0], g.cell[1], g.cell[2], g.path[0]), 0]);
}
export const galaxySeed = (universe: number, g: GalaxyAt): number => { const [parent, i] = born(universe, g); return childOf(parent, 'galaxy', i); };
export function drawnSeed(universe: number, g: Address): number {
  const [parent, i] = born(universe, g);
  return wideChild(parent, 'galaxy', i);
}
const cellSeed = (galaxy: number, [level, x, y, z]: StarPlace) => inSpace(galaxy, 'place', level, x, y, z);
export const starSeed = (galaxy: number, p: StarPlace): number => wideChild(cellSeed(galaxy, p), 'system', p[4]);

function* cells(at: readonly number[], level: number) {
  const wide = vtCellSize(level), reach = level >= binaryLevel ? binarySeparationCells(1) : 0;
  const axis = (x: number, extent: number) => {
    const q = x / wide, i = Math.floor(q), slack = Math.abs(q) * 1.2e-7 + 1e-9;
    const near = [{ index: i, outside: 0 }];
    const below = q - i - slack, above = i + 1 - q - slack;
    if (below <= extent) near.push({ index: i - 1, outside: Math.max(0, below) });
    if (above <= extent) near.push({ index: i + 1, outside: Math.max(0, above) });
    return near;
  };
  const xs = axis(at[0]!, reach), ys = axis(at[1]!, reach), zs = axis(at[2]!, reach * binaryVerticalScale / 2);
  for (const x of xs) for (const y of ys) {
    if (det.whole(x.outside, 2) + det.whole(y.outside, 2) > (reach * reach)) continue;
    for (const z of zs) yield {
      cell: [x.index, y.index, z.index] as const,
      companionOnly: x.outside > 0 || y.outside > 0 || z.outside > 0,
    };
  }
}
export function starPlace(word: number, at: readonly number[]): StarPlace {
  for (let level = 1; level <= CLIPMAP_DEPTH; level++) for (const { cell, companionOnly } of cells(at, level)) {
    const n = word - hashCellKey(level, ...cell) >>> 0;
    if ((!companionOnly && n < RANKS) || (n >= companionRank && n < companionRank + RANKS)) return [level, ...cell, n];
  }
  const id = word & 0xffffff, list = LISTS.filter(first => id >= first).length - 1;
  return list < 0 ? [0, LOOSE, 0, 0, word >>> 0] : [0, list, word >>> 24, 0, id - LISTS[list]!];
}
export const wordOf = ([level, x, y, z, n]: StarPlace): number => level ? hashCellKey(level, x, y, z) + n >>> 0 : x === LOOSE ? n : (y << 24) + LISTS[x]! + n >>> 0;
export function placeOf(galaxy: number, seed: number, at: readonly number[]): StarPlace | null {
  const low = seed % 4294967296, sound = (p: StarPlace) => starSeed(galaxy, p) === seed ? p : null;
  for (let level = 1; level <= CLIPMAP_DEPTH; level++) for (const { cell, companionOnly } of cells(at, level)) {
    const own = cellSeed(galaxy, [level, ...cell, 0]);
    for (const start of companionOnly ? [companionRank] : [0, companionRank, DEAD, DEAD + companionRank]) {
      for (let n = start; n < start + RANKS; n++) if (childOf(own, 'system', n) === low) {
        const p = sound([level, ...cell, n]);
        if (p) return p;
      }
    }
  }
  for (let galaxies = 0; galaxies < 4; galaxies++) for (let list = 0; list < LISTS.length; list++) {
    const own = cellSeed(galaxy, [0, list, galaxies, 0, 0]);
    for (let n = 0; n < 1e5; n++) if (childOf(own, 'system', n) === low) { const p = sound([0, list, galaxies, 0, n]); if (p) return p; }
  }
  return null;
}
