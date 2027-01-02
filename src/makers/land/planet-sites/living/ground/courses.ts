import { add, dot, scale } from '../../../terrain/noise';
import type { Vector3 } from '../../../../../core/math/vec';
import { LAKE, REACH } from '../globe';
import type { Living } from './relief';

interface Reach { a: Vector3; ab: Vector3; l2: number; za: number; zb: number; qa: number; qb: number }
interface Lake { marginM: number; c: Vector3; r: number; z: number; deep: number; index: number }

export const NEAR_WORDS = 5;
interface Courses { reaches: Reach[]; lakes: Lake[]; distances: Float64Array }

export function coursesAt({ globe, radiusM }: Pick<Living, 'globe' | 'radiusM'>, texelM: number) {
  const cells = new Map<number, Courses>();
  const { rivers, lakes, list, start } = globe;
  const count = rivers.length / REACH;
  function inCell(cell: number): Courses {
    const cached = cells.get(cell);
    if (cached) return cached;
    const reaches: Reach[] = [], pools: Lake[] = [];
    for (let i = start[cell]!; i < start[cell + 1]!; i++) {
      const id = list[i]!;
      if (id < count) {
        const o = id * REACH;
        const qa = rivers[o + 8]!, qb = rivers[o + 9]!;
        const a = scale([rivers[o]!, rivers[o + 1]!, rivers[o + 2]!], radiusM);
        const b = scale([rivers[o + 3]!, rivers[o + 4]!, rivers[o + 5]!], radiusM);
        const ab = add(b, scale(a, -1));
        reaches.push({ a, ab, l2: Math.max(dot(ab, ab), 1), za: rivers[o + 6]!, zb: rivers[o + 7]!, qa, qb });
      } else {
        const o = (id - count) * LAKE, r = lakes[o + 3]!;
        if (r <= 0.2 * texelM) continue;
        const c = scale([lakes[o]!, lakes[o + 1]!, lakes[o + 2]!], radiusM);
        pools.push({ c, r, z: lakes[o + 4]!, deep: lakes[o + 5]!, index: id - count, marginM: 1.2 * r + 6500 });
      }
    }
    const courses = { reaches, lakes: pools, distances: new Float64Array(NEAR_WORDS * (reaches.length + pools.length)) };
    cells.set(cell, courses);
    return courses;
  }
  return { inCell, counts() {
    let reaches = 0, lakes = 0;
    for (const cell of cells.values()) { reaches += cell.reaches.length; lakes += cell.lakes.length; }
    return { reaches, lakes };
  } };
}
