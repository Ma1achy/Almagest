import type { Vector3 } from '../../../../core/math/vec';

export function vertexAt(floats: Float32Array, at: number): Vector3 {
  return [floats[at]! + floats[at + 4]!, floats[at + 1]! + floats[at + 5]!, floats[at + 2]! + floats[at + 6]!];
}
