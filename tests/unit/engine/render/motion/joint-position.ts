import kind from '../../../../../src/engine/render/shaders/kind.wgsl?raw';
import type { Vector3 } from '../../../../../src/core/physics/matter/types';
import { compute } from '../shaders/compute';

const position = compute(`
  struct Head { joints: u32 }
  @group(0) @binding(2) var<storage, read> pool: array<u32>;
  ${kind}`, `
  let p = vec3f(given[0], given[1], given[2]);
  let at = jointed(joint(Head(0u), u32(given[3])), p);
  result[0] = at.x;
  result[1] = at.y;
  result[2] = at.z;`, 3);

export function jointPositionM(rows: Float32Array, index: number, pointM: Vector3): Vector3 {
  const at = position(new Float32Array([...pointM, index]), 1, rows);
  return [at[0]!, at[1]!, at[2]!];
}
