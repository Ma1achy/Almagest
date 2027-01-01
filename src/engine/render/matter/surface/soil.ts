import { rockSeed } from '../../../../makers/land/terrain/rock-look/seed';
import type { ScreeSpec } from '../../../../makers/land/terrain/rock-look/records';
import { stoneDiametersM } from '../../../../makers/land/terrain/relief/detail/cover';
import type { Page } from '../../../../makers/land/planet-sites/land/pack';
import { datumRadiusM } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { add, cross, dot, len, scale, sub, unit } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';
import { gridFaces } from '../../debug-picture/surface/sphere';
import type { GroundSamples } from '../gives';

import { DEPOSIT_WORDS, EDGES_AT, FACET_WORDS, FACETS, GROUND_SIDE, HEADER, NODE_WORDS, ROCK_AT, ROCK_WORDS, SCREE_AT, SOIL_WORDS, groundLocation } from './soil-layout';

export * from './soil-layout';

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
