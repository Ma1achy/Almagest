import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground-rows';
import { FAMILIES } from '../../../../../../src/engine/simulate/matter/families/index';

const names = ['white sinter', 'orange mat', 'pale soil', 'meadow grass', 'soil', 'granite', 'dust', 'limestone'];
const rows = groundRows(names, { seed: 21, gravity: 9.81, ageGyr: 1, air: true, rainMm: 500 }).slice(0, names.length);
const PLACES = 1500, WIDE_M = 0.2;

it.runIf(able)('keeps the light of a soil whose every feature lies inside a pixel, against the full law', () => {
  const code = matterCode(FAMILIES, new Set(['grains', 'crystal', 'layered']), { extras: false, mixed: false, read: false, unresolved: true }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 2u;
  let r = unpack_material(row);
  let fp = ${WIDE_M};
  let n = vec3f(0.0, 0.0, 1.0);
  let c = Cause(0.0, 0.5, 1.0, 0.3);
  var sent = vec3f(0.0);
  var rough = 0.0;
  for (var k = 0u; k < ${PLACES}u; k++) {
    let p = vec3f(f32(k % 40u), f32(k / 40u), 0.0) * 7.3 * fp;
    var young: Matter;
    if (id.x % 2u == 0u) { young = mat_young(r, p, n, fp, c); } else { young = mat_unresolved(r, p, n, fp); }
    let m = surfaceMaterial(r, p, n, fp, mat_aged(r, young, p, fp, c));
    let skin = matter_skin(m);
    sent += skin.sent;
    rough += skin.rough * skin.rough;
  }
  let at = 4u * id.x;
  result[at] = sent.x / ${PLACES}.0; result[at + 1u] = sent.y / ${PLACES}.0; result[at + 2u] = sent.z / ${PLACES}.0;
  result[at + 3u] = sqrt(rough / ${PLACES}.0);
  result[${8 * names.length}u + row] = f32(largestFeatureM(r) <= fp);
}`;
  const table = new MatterTable();
  rows.forEach(row => table.add(row!));
  const out = runNative(code, [table.words(visibleBands, 'surface'), new Float32Array(9 * names.length)], 2 * names.length);
  names.forEach((name, i) => {
    const full = [...out.subarray(8 * i, 8 * i + 4)], mean = [...out.subarray(8 * i + 4, 8 * i + 8)];
    console.log(name, 'full', full.map(v => v.toFixed(3)).join(' '), 'mean', mean.map(v => v.toFixed(3)).join(' '), 'ratio', mean.map((v, c) => (v / full[c]!).toFixed(3)).join(' '));
  });
  const short = names.filter((_, i) => out[8 * names.length + i]);
  expect(short).toEqual(['white sinter', 'orange mat', 'pale soil', 'meadow grass', 'dust']);
  for (const name of short) {
    const i = names.indexOf(name);
    for (let c = 0; c < 3; c++) expect(out[8 * i + 4 + c]! / out[8 * i + c]!).toBeCloseTo(1, 2);
    expect(Math.abs(out[8 * i + 7]! / out[8 * i + 3]! - 1)).toBeLessThan(0.2);
  }
}, 200000);
