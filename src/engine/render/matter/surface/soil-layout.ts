import { GROUND_SIDE } from '../../debug-picture/surface/sphere';

export { GROUND_SIDE };
export const GROUND_CELL_M = 512;
export function groundLocation(at: readonly number[]) {
  const cell = at.map(x => Math.floor(x / GROUND_CELL_M));
  return { cell, restM: at.map((x, i) => x - cell[i]! * GROUND_CELL_M) };
}
export const FACETS = 2 * GROUND_SIDE ** 2;
export const BORDER = GROUND_SIDE / 2;
export const ACROSS = GROUND_SIDE + 2 * BORDER;
// source: SoilPage in soil.wgsl, in 32-bit words
export const RING_AT = 8 + ACROSS ** 2;
// source: soil.wgsl, nine pages, the lowest and the highest of the page, and the share of its rock that it still lacks
export const ROCK_LACKS_AT = RING_AT + 11;
export const HEADER = RING_AT + 12;
// source: the face, level and place of a page behind its first four words, SoilPage
export const TILE_AT = 4;
export const FACET_WORDS = 12, NODE_WORDS = 12;
export const SOIL_NODES = (GROUND_SIDE + 1) ** 2, DEPOSIT_WORDS = 16;
export const RELIEF_AT = HEADER + FACET_WORDS * FACETS + NODE_WORDS * SOIL_NODES;
export const EDGES_AT = RELIEF_AT + 2;
// source: the lowest four bits name the open sides of a page, the next four its quarters that a finer page stands on
export const COVERED_AT = 4, COVERED = 15 << COVERED_AT;
export const allCovered = (edges: number) => (edges & COVERED) === COVERED;
export const SOILS_AT = RELIEF_AT + 3;
export const SHELL_AT = RELIEF_AT + 4;
export const ROCK_AT = RELIEF_AT + 8;
export const SCREE_AT = ROCK_AT + 32;
export const ROCK_WORDS = SCREE_AT - ROCK_AT + 8;
export const SOIL_WORDS = ROCK_AT + ROCK_WORDS + DEPOSIT_WORDS * SOIL_NODES;
