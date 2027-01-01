import { rockSeed } from '../../../../makers/land/terrain/rock-look/seed';
import type { ScreeSpec } from '../../../../makers/land/terrain/rock-look/records';
import { stoneDiametersM } from '../../../../makers/land/terrain/relief/detail/cover';
import type { Page } from '../../../../makers/land/planet-sites/land/pack';
import { datumRadiusM } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { add, cross, dot, len, scale, sub, unit } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';
import { GROUND_SIDE, gridFaces } from '../../debug-picture/surface/sphere';
import type { GroundSamples } from '../gives';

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

type Scree = Pick<ScreeSpec, 'sizesM' | 'reposeTan' | 'wearShare' | 'roughM' | 'totalStoneCover'>;

export function screeWords(scree: Scree, reachM: number) {
  return [...scree.sizesM, scree.reposeTan, scree.wearShare, scree.roughM, scree.totalStoneCover, reachM];
}

export function soilRows({ pointsM, names, shares, radiusM, datum }: GroundSamples, fields: Float32Array, stones?: Page['stones']) {
  if (names.length > 8 || pointsM.length !== (GROUND_SIDE + 1) ** 2) broken('Fit eight soils and the corners of a ground page');
  const words = new Uint32Array(SOIL_WORDS - HEADER), data = new Float32Array(words.buffer);
  let at = 0;
  gridFaces(GROUND_SIDE, (a, b, c) => {
    const p = pointsM[a]!, q = pointsM[b]!, r = pointsM[c]!;
    const centre = scale(add(add(p, q), r), 1 / 3);
    const normal = unit(cross(sub(q, p), sub(r, p)));
    const { restM, cell } = groundLocation(centre);
    data.set(restM, at);
    data[at + 3] = len(centre) - radiusM;
    words.set(cell, at + 4);
    words[at + 7] = a | b << 8 | c << 16;
    data.set(dot(normal, centre) < 0 ? scale(normal, -1) : normal, at + 8);
    data[at + 11] = len(sub(r, p));
    at += FACET_WORDS;
  });
  for (let i = 0; i < pointsM.length; i++, at += NODE_WORDS) {
    data.set(shares.subarray(i * names.length, (i + 1) * names.length), at);
    data.set(fields.subarray(4 * i, 4 * i + 4), at + 8);
  }
  if (stones) {
    data[ROCK_AT - HEADER] = rockSeed(stones.seed);
    data.set(screeWords({ ...stones, sizesM: stoneDiametersM, reposeTan: 0 }, 0), SCREE_AT - HEADER);
  }
  at = ROCK_AT + ROCK_WORDS - HEADER;
  for (let i = 0; i < pointsM.length; i++) {
    const p = pointsM[i]!;
    data[at + DEPOSIT_WORDS * i + 7] = len(p) - (datum ? datumRadiusM(datum, p) : radiusM);
  }
  return words;
}

export function movedRows(grid: GroundSamples) {
  const from = grid.rows!, fields = new Float32Array(4 * grid.pointsM.length);
  for (let n = 0; n < grid.pointsM.length; n++) fields.set(nodeFields(from, n), 4 * n);
  const rows = soilRows(grid, fields);
  rows.set(from.subarray(ROCK_AT - HEADER, ROCK_AT - HEADER + ROCK_WORDS), ROCK_AT - HEADER);
  return rows;
}

export function nodeFields(rows: Uint32Array, index: number) {
  const start = rows.byteOffset + 4 * (FACETS * FACET_WORDS + NODE_WORDS * index + 8);
  return new Float32Array(rows.buffer, start, 4);
}

export function soilFields(rows: Uint32Array, corners: number[], weights: number[], shares: Record<string, number>) {
  const nodes = corners.map(index => nodeFields(rows, index));
  const field = (channel: number) => nodes.reduce((sum, node, i) => sum + weights[i]! * node[channel]!, 0);
  const kelvin = field(1);
  return { shares, wet: field(0), ...kelvin > 0 && { kelvin }, pebbles: field(2), water: field(3) };
}


export function edgedPages() {
  const saved = new WeakMap<GroundSamples, GroundSamples>();
  return (grid: GroundSamples, edges: number) => {
    const last = saved.get(grid);
    if (last?.rows?.[EDGES_AT - HEADER] === edges) return last;
    const rows = grid.rows!.slice();
    rows[EDGES_AT - HEADER] = edges;
    const page = { ...grid, rows };
    saved.set(grid, page);
    return page;
  };
}
