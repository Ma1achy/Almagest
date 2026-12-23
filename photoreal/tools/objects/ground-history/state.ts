// The ground state: what the ground is at a place, in plain quantities. The picture is drawn from this and nothing else.
// Kept as one row of numbers so that a page can hold it as small maps and blend it between places. Lengths marked (log2) are kept as powers of two.
export const NAMES = [
  // loose cover
  'cover', 'grain', 'sort', 'rnd', 'fine', 'damp', 'cr', 'cg', 'cb',
  // stones in and on it
  'stones', 'stoneL', 'stoneR', 'stoneCut', 'sunk', 'er', 'eg', 'eb',
  // cracks of the loose cover: one pattern whatever shrank
  'plate', 'plateD', 'plateO', 'plateE', 'plateF', 'plateHex', 'plateOn',
  // cracks and break of the rock
  'block', 'open', 'step', 'hex', 'worn', 'flakeT', 'flake', 'shell', 'ledge',
  // holes
  'pit', 'pitA', 'pitBed', 'bub', 'bubA',
  // wind marks
  'flute', 'polish', 'wx', 'wy', 'rip', 'ripH', 'rip2', 'rip2H',
  // coats and skins. amounts: optical depth of pigment, or share
  'rust', 'varn', 'dust', 'dr', 'dg', 'db', 'lime', 'salt', 'frost', 'glass', 'rope', 'rind', 'bleach',
  // life
  'mat', 'mr', 'mg', 'mb', 'lichen', 'turf',
  // airless
  'pock', 'pockMin', 'ripe',
  // steps built by minerals, and rills
  'terrace', 'rill',
  // how far lying snow or ice has thawed
  'melt',
] as const;
export type Key = (typeof NAMES)[number];
export const G = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Key, number>, NG = NAMES.length;
export type Ground = Float64Array;
export const bare = (): Ground => { const s = new Float64Array(NG); s[G.grain!] = -11; s[G.sort] = 1; s[G.plate] = -2; s[G.block] = 0; s[G.stoneL] = -4; s[G.pit] = -5; s[G.bub] = -7; s[G.rip] = -3.3; s[G.rip2] = 1; s[G.wx] = 1; s[G.flakeT] = 0.01; s[G.ripe] = 0; return s; };
export const lg = (x: number) => Math.log2(Math.max(x, 1e-6));
export const get = (s: Ground, k: Key): number => s[G[k]]!;
export const set = (s: Ground, k: Key, v: number): void => { s[G[k]] = v; };
export const up = (s: Ground, k: Key, v: number): void => { if (v > s[G[k]]!) s[G[k]] = v; };
export const scale = (s: Ground, k: Key, v: number): void => { s[G[k]]! *= v; };
