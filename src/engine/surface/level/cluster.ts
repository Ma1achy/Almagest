import type { Made } from '../../things/kind';
import { facesOf } from '../../solid/bodies';
import { bounds, identical, measure, worst, type SurfaceError } from '../measure';
import { clusterIndices, compact, reduce, triangleTarget, type MeshRows } from '../reduce';
import type { Vector3 } from '../../solid/vec';

export interface Region {
  at: Vector3;
  reachM: number;
  first: number;
  count: number;
  error: SurfaceError;
}

export function clusterLevel(near: Made, rows: MeshRows, radiusPx: number): Made {
  const { stride, head = 0 } = rows;
  const groups = clusterIndices(near, rows);
  const regions: Region[] = [];
  const share = triangleTarget(radiusPx, near.index.length / 3) / Math.max(1, near.index.length / 3);
  const body = { words: near.words.subarray(head), index: near.index }, layout = { ...rows, head: 0 };
  const indices: number[] = [];
  for (const ids of groups) {
    const source: number[] = [], reduced: number[] = [];
    const full = compact(body, layout, ids, source);
    const target = Math.ceil(share * ids.length / 3);
    const part = reduce(full, layout, target, reduced);
    const surface = facesOf(full, stride), { centreM } = bounds([surface]);
    let reachM = 0;
    for (let i = 0; i < surface.p.length; i += 3) {
      const x = surface.p[i]! - centreM[0], y = surface.p[i + 1]! - centreM[1], z = surface.p[i + 2]! - centreM[2];
      reachM = Math.max(reachM, Math.sqrt(x * x + y * y + z * z));
    }
    const error = part === full ? identical : measure(surface, facesOf(part, stride));
    regions.push({ at: centreM, reachM, first: indices.length, count: part.index.length, error });
    for (const v of part.index) indices.push(source[part === full ? v : reduced[v]!]!);
  }
  const packed = indices.length === near.index.length
    ? { words: near.words.slice(), index: Uint32Array.from(indices) }
    : compact(near, rows, indices);
  return { ...packed, regions, error: worst(regions.map(r => r.error)) };
}
