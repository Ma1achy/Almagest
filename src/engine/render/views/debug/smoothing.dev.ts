import { vertexAt } from '../../matter/surface/vertex';
import { add, cross, sub, unit, type Vector3 } from '../../../../core/math/vec';
import type { FlatRows } from '../../debug-picture/rows.gpu';

export function cornerNormals({ count, floats, words, stride }: FlatRows) {
  const sums = new Map<string, Vector3>();
  const point = (at: number) => vertexAt(floats, at);
  const key = (at: number) => [words[at + 7], ...point(at)].join('/');
  for (let i = 0; i < count * stride; i += 3 * stride) {
    const a = point(i);
    const normal = cross(sub(point(i + stride), a), sub(point(i + 2 * stride), a));
    for (let j = 0; j < 3; j++) {
      const id = key(i + j * stride), previous = sums.get(id);
      sums.set(id, previous ? add(previous, normal) : normal);
    }
  }
  const result = new Float32Array(count * 3);
  for (const [id, normal] of sums) sums.set(id, unit(normal));
  for (let i = 0; i < count; i++) result.set(sums.get(key(i * stride))!, 3 * i);
  return result;
}
