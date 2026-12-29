import { expect, it } from 'vitest';
import { type MaterialRow, NONE } from '../../../../../src/core/physics/matter/types';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { able, runNative } from '../../../helpers/native';

function cuts(row: MaterialRow, cellM: number, spanM: number) {
  const table = new MatterTable();
  table.add({ ...row, film: NONE, filmUm: 0 });
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> input: array<f32>;
@group(0) @binding(2) var<storage, read_write> cuts: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x % 2048u) * input[1] / 2048.0, 0.0, 0.09 + 0.1 * f32(id.x / 2048u));
  cuts[id.x] = materialHeightM(0u, p, vec3f(0.0, -1.0, 0.0), input[0], Cause(0.0, 0.5, 0.0, 0.5));
}`;
  const count = 2048 * 8;
  return runNative(code, [table.words(EYE), Float32Array.of(cellM, spanM), new Float32Array(count)], count);
}

it.runIf(able)('leaves most of a bed intact between intersecting joints', () => {
  const rock = KINDS.sandstone();
  const heights = cuts({ ...rock, reliefM: 0, own: [0, 0, .014, 0, 0, 0, 0, .3, 0] }, .001, 4);
  const crossings = Array.from({ length: 8 }, (_, i) => {
    const line = heights.slice(i * 2048, (i + 1) * 2048);
    const top = Math.max(...line);
    return line.filter((h, k) => h < top && line[k - 1] === top).length;
  });
  expect(Math.max(...crossings)).toBeGreaterThan(0);
  expect(Math.max(...crossings)).toBeLessThan(4 / rock.piece.height / 2);
});

it.runIf(able)('keeps pores on a fired face shallower than its surface roughness', () => {
  const brick = KINDS.brick();
  const row = { ...brick, piece: { ...brick.piece, depth: 0, joint: 0 } };
  const withPores = cuts(row, .001, .5);
  const smooth = cuts({ ...row, own: brick.own.map((x, i) => i === 5 ? 0 : x) }, .001, .5);
  const depths = withPores.map((v, i) => smooth[i]! - v);
  expect(Math.max(...depths)).toBeGreaterThan(0);
  expect(Math.max(...depths)).toBeLessThan(brick.reliefM);
});

it.runIf(able)('cuts scratches into the metal without raising one lip or keeping the full depth below a pixel', () => {
  const row = { ...KINDS['worn steel'](), reliefM: 0, own: [.05, .0004, .5, .3, 0, .08, 0, .0004] };
  const near = cuts(row, .00005, .5), far = cuts(row, .002, .5);
  expect(Math.max(...near)).toBe(0);
  expect(Math.min(...near)).toBeLessThan(0);
  expect(Math.min(...far)).toBeGreaterThan(Math.min(...near));
});

it.runIf(able)('merges the two walls of unresolved scratches into roughness', () => {
  const table = new MatterTable();
  table.add({ ...KINDS['worn steel'](), reliefM: 0, film: NONE, own: [.05, .0004, .5, .3, 0, .08, 0, .0004] });
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> slope: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(f32(id.x) * 0.002, 0.0, 0.12);
  let m = mat_at(0u, p, vec3f(0.0, -1.0, 0.0), 0.002, Cause(0.0, 0.5, 0.0, 0.5));
  slope[id.x] = length(m.n.xz);
}`;
  const values = runNative(code, [table.words(EYE), new Float32Array(2048)], 2048);
  expect(Math.max(...values)).toBe(0);
});

it('uses one crack profile in ice and in a drying coat', () => {
  const code = matterCode();
  expect(code.match(/fn crackShare\(/g)).toHaveLength(1);
  for (const id of ['ice', 'coat']) {
    const body = code.split('fn mat_' + id + '(')[1]!.split('\n}')[0]!;
    expect(body).toContain('crackShare(');
  }
});
