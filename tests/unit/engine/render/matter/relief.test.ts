import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { able, runNative } from '../../../helpers/native';

const heightProbe = (axis: 'x' | 'y', cellM: number, stepM: number) => matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 16u;
  let p = vec3f(0.019 + 0.021 * f32(id.x % 16u), 0.041, 0.0);
  let n = vec3f(0.0, 0.0, 1.0);
  let c = Cause(0.0, 0.5, 1.0, 0.0);
  let fp = ${cellM};
  var delta = vec3f(0.0);
  delta.${axis} = ${stepM};
  let left = materialHeightM(row, p - delta, n, fp, c);
  let right = materialHeightM(row, p + delta, n, fp, c);
  let base = mat_at(row, p, n, fp, c);
  let m = surfaceMaterial(unpack_material(row), p, n, fp, base);
  let h = heightM;
  let visible = reliefSun(row, p, n, fp, c, normalize(vec3f(1.0, 0.0, 0.1)), 0.005);
  let mismatch = (right - left) / (2.0 * delta.${axis}) + m.n.${axis} / m.n.z;
  readings[id.x] = vec4f(h, mismatch, visible, heightM - h);
}`;

it.runIf(able)('measures the actual rise of every family, keeps it through a shadow ray and differentiates the bump field', () => {
  const table = new MatterTable();
  const granite = KINDS.granite();
  table.add({ ...granite, own: [0, 0, 0, 0, .5] });
  for (const make of Object.values(KINDS)) table.add(make());
  const count = table.materials.length * 16;
  const values = runNative(heightProbe('x', .0001, .00001), [table.words(EYE), new Float32Array(4 * count)], count);
  for (const [i, row] of table.materials.entries()) {
    const heights = new Set<number>();
    for (let j = 0; j < 16; j++) {
      const at = 4 * (16 * i + j);
      heights.add(values[at]!);
      if (!i) expect(Math.abs(values[at + 1]!)).toBeLessThan(.002);
      expect(values[at + 3]).toBe(0);
    }
    expect(heights.size, String(row.family)).toBeGreaterThan(1);
  }
  const shadows = values.filter((_, i) => i % 4 === 2);
  expect(Math.min(...shadows)).toBe(0);
  expect(Math.max(...shadows)).toBe(1);
});

it.runIf(able)('gives the bundles of unresolved grooves a height consistent with the mirror normal', () => {
  const table = new MatterTable();
  const plate = KINDS['brushed aluminium']();
  table.add({ ...plate, reliefM: 0, own: plate.own.map((x, i) => i === 2 ? 0 : x) });
  const values = runNative(heightProbe('y', .0004, .000001), [table.words(EYE), new Float32Array(64)], 16);
  expect(new Set(values.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(1);
  for (let i = 1; i < values.length; i += 4) expect(Math.abs(values[i]!)).toBeLessThan(.002);
});
