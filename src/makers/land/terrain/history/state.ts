import { log2 } from '../../../../core/math/det';

export const NAMES = [
  'cover', 'grain', 'sort', 'rnd', 'fine', 'damp', 'cr', 'cg', 'cb',
  'stones', 'stoneL', 'stoneR', 'stoneCut', 'sunk', 'er', 'eg', 'eb',
  'plate', 'plateD', 'plateO', 'plateE', 'plateF', 'plateHex', 'plateOn',
  'block', 'open', 'step', 'hex', 'worn', 'flakeT', 'flake', 'shell', 'ledge',
  'pit', 'pitA', 'pitBed', 'bub', 'bubA',
  'flute', 'polish', 'wx', 'wy', 'rip', 'ripH', 'rip2', 'rip2H',
  'rust', 'varn', 'dust', 'dr', 'dg', 'db', 'lime', 'salt', 'frost', 'glass', 'rope', 'rind', 'bleach',
  'mat', 'mr', 'mg', 'mb', 'lichen', 'turf',
  'pock', 'pockMin', 'ripe',
  'terrace', 'rill',
  'melt',
] as const;
export type Key = (typeof NAMES)[number];
export const GROUND_INDEX = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Key, number>, GROUND_FIELDS = NAMES.length;
export type Ground = Float64Array;
export const bare = (): Ground => { const s = new Float64Array(GROUND_FIELDS); s[GROUND_INDEX.grain!] = -11; s[GROUND_INDEX.sort] = 1; s[GROUND_INDEX.plate] = -2; s[GROUND_INDEX.block] = 0; s[GROUND_INDEX.stoneL] = -4; s[GROUND_INDEX.pit] = -5; s[GROUND_INDEX.bub] = -7; s[GROUND_INDEX.rip] = -3.3; s[GROUND_INDEX.rip2] = 1; s[GROUND_INDEX.wx] = 1; s[GROUND_INDEX.flakeT] = 0.01; s[GROUND_INDEX.ripe] = 0; return s; };
export const log2Clamped = (x: number) => log2(Math.max(x, 1e-6));
export const get = (s: Ground, k: Key): number => s[GROUND_INDEX[k]]!;
export const set = (s: Ground, k: Key, v: number): void => { s[GROUND_INDEX[k]] = v; };
export const raiseField = (s: Ground, k: Key, v: number): void => { if (v > s[GROUND_INDEX[k]]!) s[GROUND_INDEX[k]] = v; };
export const scale = (s: Ground, k: Key, v: number): void => { s[GROUND_INDEX[k]]! *= v; };
