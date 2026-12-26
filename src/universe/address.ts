/**
 * From the universe's seed down to a star: one address, one seed (core/chain.ts). A galaxy is a halo of the web's lattice and the slots by which its satellites fell in, or a scene of the list; a star is a
 * cell of its galaxy's star field and a rank in it. How many stars are drawn, from where one looks and in which order one asks change neither. Below a star the ids of its record go on (systems/record.ts).
 *
 * The web's own names stay 64 bits wide and are mixed where it is made (hosts.ts): it holds more galaxies than 32 bits can tell apart. They and the seeds here follow from the same address.
 */
import { byName, childOf, inSpace, wideChild } from '../core/chain';
import led from './led-to.json';
import type { Address } from './interface';
import type { GalaxyAt } from '../names/where';
import { binaryLevel, binarySeparationCells, binaryVerticalScale, companionRank, hashCellKey, vtCellSize } from './lattice';
import { CLIPMAP_DEPTH } from '../engine/config';

/** Seeds of the galaxies of the first universe that a visitor is led to, by address: its named scenes and where it begins (scenes.json, session/universe.ts STARTS), as they were on 25 December 2026. */
const LED_TO = led as Readonly<Record<string, number | undefined>>;

/** Where a star stands in its galaxy: level of the lattice, cell, rank there. At level 0 are the stars a galaxy has one by one: x says which list (LISTS), y which galaxy of a scene of several. */
export type StarPlace = readonly [level: number, x: number, y: number, z: number, n: number];
/** First number of each list in the star field's words (camera-starfield.ts): the galaxy's brightest, the measured ones near the Sun, those that light nebulae. The last takes any other word whole. */
const LISTS = [200000, 400000, 500000] as const, LOOSE = 3;
/** Ranks of a cell: single stars and first ones of a pair, then the seconds of pairs. */
const RANKS = 228;
/** Then the dead star beside each: no point of the star field (remnants of lone stars, session/star-system.ts). */
export const DEAD = 4096;
export const isPlace = (p: unknown): p is StarPlace => Array.isArray(p) && p.length === 5 && p.every(Number.isSafeInteger) && p[0] >= 0 && p[0] <= CLIPMAP_DEPTH && p[4] >= 0 && p[4] < 4294967296 && (p[0] > 0 || p[1] >= 0 && p[1] <= LOOSE && p[2] >= 0 && p[2] < 256 && p[3] === 0);

/** What a galaxy is a child of, and which: a halo's own one is its child 0, a satellite the child of its host by its slot. */
function born(universe: number, g: GalaxyAt): [parent: number, index: number] {
  const all = childOf(universe, 'universe');
  if (!('cell' in g)) return [byName(all, 'galaxy', g.scene), g.seed];
  return g.path.slice(1).reduce<[number, number]>(([p, i], s) => [childOf(p, 'galaxy', i), s], [inSpace(all, 'group', g.level, g.cell[0], g.cell[1], g.cell[2], g.path[0]), 0]);
}
/** What a galaxy's stars hang on. */
export const galaxySeed = (universe: number, g: GalaxyAt): number => { const [parent, i] = born(universe, g); return childOf(parent, 'galaxy', i); };
export const keptDrawingSeed = (universe: number, g: Address) => universe === 1 ? LED_TO[`${g.level}/${g.cell.join('/')}/${g.path.join('/')}`] : undefined;
/** The seed a galaxy of the catalogue is drawn from: the same in its lower 32 bits, 53 in all. Those that people were led to keep the one they had. */
export function drawnSeed(universe: number, g: Address): number {
  const kept = keptDrawingSeed(universe, g), [parent, i] = born(universe, g);
  return kept ?? wideChild(parent, 'galaxy', i);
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
    if (x.outside ** 2 + y.outside ** 2 > reach ** 2) continue;
    for (const z of zs) yield {
      cell: [x.index, y.index, z.index] as const,
      companionOnly: x.outside > 0 || y.outside > 0 || z.outside > 0,
    };
  }
}
/** The place of a star as the star field hands it over: its word there and where it stands. */
export function starPlace(word: number, at: readonly number[]): StarPlace {
  for (let level = 1; level <= CLIPMAP_DEPTH; level++) for (const { cell, companionOnly } of cells(at, level)) {
    const n = word - hashCellKey(level, ...cell) >>> 0;
    if ((!companionOnly && n < RANKS) || (n >= companionRank && n < companionRank + RANKS)) return [level, ...cell, n];
  }
  const id = word & 0xffffff, list = LISTS.filter(first => id >= first).length - 1;
  return list < 0 ? [0, LOOSE, 0, 0, word >>> 0] : [0, list, word >>> 24, 0, id - LISTS[list]!];
}
export const wordOf = ([level, x, y, z, n]: StarPlace): number => level ? hashCellKey(level, x, y, z) + n >>> 0 : x === LOOSE ? n : (y << 24) + LISTS[x]! + n >>> 0;
/** The same from its seed, for a star that a link brought: a few milliseconds. Null for a system that is no star of this galaxy. */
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
