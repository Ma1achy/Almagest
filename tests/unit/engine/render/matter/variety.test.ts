import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE, draw } from '../../../../../src/engine/render/matter/sheet.dev';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { fragments, sections } from '../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('clusters basalt vesicles into flow-aligned trains', () => {
  const table = new MatterTable();
  table.add(sections.basalt);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = unpack_material(0u);
  let y = id.x / 64u;
  let x = id.x % 64u;
  let p = vec3f(f32(x) * 0.002, f32(y) * 0.001, 0.0);
  let m = inclusions(row, p, 0.0001, matter_of(row, vec3f(0.0, 0.0, 1.0)), 1.0);
  result[id.x] = select(0.0, 1.0, m.open < 0.8);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(64 * 64)], 64 * 64);
  const bandMeans: number[] = [];
  for (let band = 0; band < 16; band++) {
    let sum = 0;
    for (let dy = 0; dy < 4; dy++) for (let x = 0; x < 64; x++) sum += out[(band * 4 + dy) * 64 + x]!;
    bandMeans.push(sum / 256);
  }
  const maxBand = Math.max(...bandMeans);
  const minBand = Math.min(...bandMeans);
  expect(maxBand).toBeGreaterThan(minBand * 2.5);
});

it.runIf(able)('resolves upright moss shoots on mossy shingle and mixed mineral rocks in gravel', () => {
  const mossPanel = SHEETS.deposition!.panels.find(p => p.label === 'moss on shingle 0.1')!;
  const table = new MatterTable();
  table.add(mossPanel.row);
  table.add(KINDS.gravel());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = f32(id.x % 64u);
  let y = f32(id.x / 64u);
  let p = vec3f(x, y, 0.0) * 0.0005;
  let rMoss = unpack_material(0u);
  let c = Cause(0.0, 0.5, 1.0, 1.0);
  let base = matter_of(rMoss, vec3f(0.0, 0.0, 1.0));
  var young = base;
  young.open = 0.6;
  let m = mat_aged(rMoss, young, p, 0.0004, c);
  let g = mat_young(unpack_material(1u), vec3f(x, y, 0.0) * 0.006, vec3f(0.0, 0.0, 1.0), 0.0002, Cause(0.0, 0.5, 1.0, 0.3));
  result[id.x] = vec4f(m.shade, length(m.n.xy), g.share.x, g.share.z);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(4096 * 4)], 4096);
  const shades: number[] = [];
  const tilts: number[] = [];
  let hasFlint = false;
  let hasLimestone = false;
  for (let i = 0; i < 4096; i++) {
    shades.push(out[4 * i]!);
    tilts.push(out[4 * i + 1]!);
    if (out[4 * i + 2]! > 0.7) hasFlint = true;
    if (out[4 * i + 3]! > 0.7) hasLimestone = true;
  }
  const shadeSpan = Math.max(...shades) - Math.min(...shades);
  const meanTilt = tilts.reduce((a, b) => a + b) / tilts.length;
  expect(shadeSpan).toBeGreaterThan(0.25);
  expect(meanTilt).toBeGreaterThan(0.15);
  expect(hasFlint).toBe(true);
  expect(hasLimestone).toBe(true);
});

it('assigns distinct 60 m catchments to different specimens while holding one specimen constant across scales', () => {
  const coast60 = SHEETS.coast!.panels.filter(p => p.widthM === 60);
  const coastSeeds = new Set(coast60.map(p => draw([p], 8).given[14]));
  expect(coastSeeds.size).toBe(coast60.length);

  const dep60 = SHEETS.deposition!.panels.filter(p => p.widthM === 60 && !p.wet);
  const depSeeds = new Set(dep60.map(p => draw([p], 8).given[14]));
  expect(depSeeds.size).toBe(dep60.length);

  const granitePanels = SHEETS.details!.panels.filter(p => p.label.startsWith('granite '));
  const graniteSeeds = new Set(granitePanels.map(p => draw([p], 8).given[14]));
  expect(graniteSeeds.size).toBe(1);
});

it.runIf(able)('drifts intra-stone mineral shade across a single limestone fragment and etches rough karst corners', () => {
  const table = new MatterTable();
  table.add(fragments(sections.limestone));
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let r = unpack_material(0u);
  let rock = matter_table[r.layers + LAYER_COUNT - 1u].x;
  let k = f32(id.x);
  let n = vec3f(0.0, 0.0, 1.0);
  let base = matter_of(r, n);
  let c = Cause(0.0, 0.5, 1.0, 0.8);
  let centre = Section(rock, 77u, 1.0, vec4f(1.0, 0.0, 0.0, 0.0), vec3f(k * 0.001, 0.0, 0.0), 0.05, 0.8, 0.15);
  let corner = Section(rock, 77u, 1.0, vec4f(1.0, 0.0, 0.0, 0.0), vec3f(0.022, k * 0.0005, 0.0), 0.05, 0.8, 0.92);
  let mc = throughRock(centre, base, flat_of(vec3f(0.0), n), n, 0.0001, c);
  let me = throughRock(corner, base, flat_of(vec3f(0.0), n), n, 0.0001, c);
  result[id.x] = vec2f(mc.shade, me.rough - mc.rough);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(128)], 64);
  const shades = Array.from({ length: 64 }, (_, i) => out[2 * i]!);
  const roughDiff = Array.from({ length: 64 }, (_, i) => out[2 * i + 1]!).reduce((a, b) => a + b) / 64;
  expect(Math.max(...shades) - Math.min(...shades)).toBeGreaterThan(0.05);
  expect(roughDiff).toBeGreaterThan(0.02);
});
