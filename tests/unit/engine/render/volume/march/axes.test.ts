import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { eastNorth } from '../../../../../../src/core/physics/frames/stand';
import { unit, type Vector3 } from '../../../../../../src/core/math/vec';
import types from '../../../../../../src/engine/render/volume/march/types.wgsl?raw';

const shader = `
${types.match(/const VOL_NO_GRID:.*;/)![0]}
${types.match(/struct VolumeBound \{[^}]+\}/)![0]}
${types.match(/struct VolumeLightGrid \{[^}]+\}/)![0]}
@group(0) @binding(0) var<storage, read> volumeLightGrids: array<VolumeLightGrid>;
@group(0) @binding(1) var<storage, read> places: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> axes: array<vec4f>;
${types.match(/fn volumeAxes\([\s\S]+?\n\}/)![0]}
@compute @workgroup_size(1) fn check(@builtin(global_invocation_id) id: vec3u) {
  var bound: VolumeBound;
  bound.lightGrid = VOL_NO_GRID;
  bound.up = places[id.x].xyz;
  let frame = volumeAxes(bound);
  axes[2u * id.x] = vec4f(frame[0], 0.0);
  axes[2u * id.x + 1u] = vec4f(frame[1], 0.0);
}`;

it.skipIf(!able)('aligns air without a light grid to the ground even at both poles', () => {
  const places: Vector3[] = [[0, 0, 1], [0, 0, -1], unit([1e-8, 1e-8, -1]), unit([3, 4, 5])];
  const input = Float32Array.from(places.flatMap(up => [...up, 0]));
  const rows = runNative(shader, [new Float32Array(32), input, new Float32Array(2 * input.length)], places.length);
  places.forEach((up, i) => eastNorth(up).forEach((axis, j) =>
    axis.forEach((x, k) => expect(rows[8 * i + 4 * j + k]).toBeCloseTo(x, 6))));
});
