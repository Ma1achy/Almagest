import { fallRows, type Carried } from '../../../../../../../src/engine/simulate/light/lens/observer/fall';
import source from '../../../../../../../src/engine/render/light/lens/view/fall.wgsl?raw';
import { runReference } from '../../../../../makers/built/made/rust/native';

// source: lookFall in fall.ts at deb32e623 allowed 4000 steps per ray.
const shader = `${source}
@group(0) @binding(0) var<storage, read> hole: Hole;
@group(0) @binding(1) var<storage, read> ways: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  result[id.x] = hole_view_steps(ways[id.x].xyz, hole, 4000);
}`;

export function fallingRays(state: Carried, spin: number, ways: number[][]) {
  const rows = Float64Array.from(fallRows(state, spin));
  const directions = Float64Array.from(ways.flatMap(d => [...d, 0]));
  const out = runReference(shader, [rows, directions, new Float64Array(directions.length)], ways.length);
  return (_: number[], i: number) => {
    const e = out[4 * i + 3]!;
    return e === 0 ? null : { dir: [...out.subarray(4 * i, 4 * i + 3)], g: 1 / e };
  };
}
