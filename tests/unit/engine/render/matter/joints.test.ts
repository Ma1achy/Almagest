import { expect, it } from 'vitest';
import { facets, jointed, CELL } from '../../../../../src/makers/land/terrain/rock-look/blocks';
import { hex, CELL_SAMPLE } from '../../../../../src/makers/land/terrain/patterns/lib';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { able, runNative } from '../../../helpers/native';

const probe = (body: string, count: number) => {
  const table = new MatterTable();
  table.add(KINDS.granite(1));
  const code = matterCode(undefined, new Set(['crystal']), { extras: false, mixed: false }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x % 16u) - 8.0, f32(id.x / 16u) - 8.0, f32(id.x % 7u) - 3.0) / 4.0;
  ${body}
}`;
  return runNative(code, [table.words(EYE, 'surface'), new Float32Array(count * 4)], count);
};

it.runIf(able)('keeps the fracture heights, joint distances and column identities of the terrain maker', () => {
  const data = probe(`
  let face = rockFacets(p, 0.24, 0.12, 71u, 0.28);
  let block = jointedRock(p, 1.05, 1.45, 0.35, 41u);
  let column = hexColumns(p, 0.42, 0.0, 41u, 0.38);
  result[id.x] = vec4f(face.w, block.e, column.e, bitcast<f32>(column.id ^ block.id));`, 256);
  const ids = new Uint32Array(data.buffer);
  let faceM = 0, blockM = 0, columnM = 0, wrong = 0;
  for (let i = 0; i < 256; i++) {
    const x = (i % 16 - 8) / 4, y = (Math.floor(i / 16) - 8) / 4, z = (i % 7 - 3) / 4;
    const heightM = facets(x, y, z, .24, .12, 71, .28);
    jointed(x, y, z, 1.05, 1.45, .35, 41);
    hex(x / .42, y / .42, 41, .38);
    faceM = Math.max(faceM, Math.abs(heightM - data[4 * i]!));
    blockM = Math.max(blockM, Math.abs(CELL.e - data[4 * i + 1]!));
    columnM = Math.max(columnM, Math.abs(.42 * CELL_SAMPLE.e - data[4 * i + 2]!));
    if (((CELL.id ^ CELL_SAMPLE.id) >>> 0) !== ids[4 * i + 3]) wrong++;
  }
  expect({ faceM, blockM, columnM, wrong }).toEqual({
    faceM: expect.closeTo(0, 5), blockM: expect.closeTo(0, 5), columnM: expect.closeTo(0, 5), wrong: 0,
  });
});

it.runIf(able)('samples the same granite height for direct light and the shadow horizon', () => {
  const data = probe(`
  let row = unpack_material(0u);
  let normal = vec3f(0, -1, 0);
  let cause = Cause(0.0, 0.5, 0.0, 0.4);
  heightOnly = false;
  let full = mat_young(row, p, normal, 0.002, cause);
  let height = heightM;
  heightOnly = true;
  let shadow = mat_young(row, p, normal, 0.002, cause);
  result[id.x] = vec4f(abs(height - heightM), abs(height), 0, 0);`, 256);
  expect(Math.max(...data.filter((_, i) => i % 4 === 1))).toBeGreaterThan(0);
  expect(Math.max(...data.filter((_, i) => i % 4 === 0))).toBe(0);
});

it('retains cooling joints on dry ground independently of crystal aspect and the living film', async () => {
  const { groundRows } = await import('../../../../../src/engine/render/matter/surface/ground');
  const { exposureForms } = await import('../../../../../src/engine/simulate/matter/mixture');
  const [row] = groundRows(['basalt'], { seed: 1, gravity: 9.81, ageGyr: 2, air: false, rainMm: 0 });
  expect(row!.flags & exposureForms.columnar).toBeGreaterThan(0);
  expect(row!.piece.joint).toBeGreaterThan(0);
  expect(row!.filmUm).toBe(0);
});

it.runIf(able)('samples just the bounding planes and leaves outcrop joints out of detached grains', async () => {
  const { measuredMatterCode } = await import('../../../../../src/engine/render/matter/sheet.dev');
  const table = new MatterTable();
  table.add(KINDS.granite(1));
  table.add(KINDS.sandstone(1));
  const code = measuredMatterCode(true) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(0.011, 0.013, 0.002);
  let n = vec3f(0, 0, 1);
  let block = jointedRock(p, 1.05, 1.45, 0.35, 41u);
  let work = materialHashes;
  var piece: Section;
  piece.row = id.x;
  piece.id = 71u;
  piece.sizeM = 0.05;
  piece.offsetM = p;
  piece.part = 1.0;
  let m = throughRock(piece, matter_of(unpack_material(id.x), n), flat_of(p, n), n, 0.0002, Cause(0.0, 0.5, 1.0, 0.3));
  result[id.x] = vec4f(f32(work), f32(terrainCalls), block.e, m.open);
}`;
  const tracked = code.replace('fn lattice_terrain', 'var<private> terrainCalls: u32; fn lattice_terrain')
    .replace(/(fn lattice_terrain\([^{]+\{)/, '$1 terrainCalls++;');
  const [work, terrain, , , , layered] = runNative(tracked, [table.words(EYE, 'surface'), new Float32Array(8)], 2);
  // source: three eight-corner displacements, two planes per axis, four staggering keys and one block id.
  expect(work).toBe(3 * 8 + 2 * 3 + 4 + 1);
  expect(layered, 'Leave cliff fractures off sandstone chips.').toBe(work);
  expect(terrain, 'Sample the mineral section without looking up the cliff around the pebble.').toBe(work);
});
