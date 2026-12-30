import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { FINISHES } from '../../../../../src/engine/simulate/matter/finishes';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('splits glowing lava into cooled basaltic crust plates and hotter incandescent fissures', () => {
  const lava = SHEETS.heat!.panels[1]!.row;
  const table = new MatterTable();
  table.add(lava);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = f32(id.x % 64u) * 0.004;
  let y = f32(id.x / 64u) * 0.004;
  let r = unpack_material(0u);
  let p = vec3f(x, y, 0.0);
  let n = vec3f(0.0, 0.0, 1.0);
  surfaceWeather = vec2f(0.0, 1470.0);
  let m = surfaceMaterial(r, p, n, 0.002, mat_aged(r, mat_young(r, p, n, 0.002, Cause(0.0, 0.5, 1.0, 0.5)), p, 0.002, Cause(0.0, 0.5, 1.0, 0.5)));
  surfaceWeather = vec2f(0.0);
  result[id.x] = m.kelvin;
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(4096)], 4096);
  const minK = Math.min(...out);
  const maxK = Math.max(...out);
  expect(minK).toBeLessThan(1200);
  expect(maxK).toBeGreaterThan(1500);
  expect(maxK - minK).toBeGreaterThan(350);
});

it.runIf(able)('raises crisp wind ripples on dune sand and grain bands on planks at middle scale', () => {
  const table = new MatterTable();
  table.add(KINDS['dune sand']());
  table.add(KINDS.planks());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = f32(id.x % 64u);
  let y = f32(id.x / 64u);
  let d = mat_at(0u, vec3f(3.1 + x * 0.014, 1.7 + y * 0.014, 0.0), vec3f(0.0, 0.0, 1.0), 0.007, Cause(0.0, 0.5, 1.0, 0.0));
  let p = mat_at(1u, vec3f(3.1 + x * 0.008, 0.0, 1.72 + y * 0.0018), vec3f(0.0, -1.0, 0.0), 0.0047, Cause(0.0, 0.5, 1.0, 0.1));
  result[id.x] = vec4f(length(d.n.xy), p.shade, surfaceOptics.glint, p.rough);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(4096 * 4)], 4096);
  let duneSq = 0;
  let minShade = 9;
  let maxShade = 0;
  let maxGlint = 0;
  for (let i = 0; i < 4096; i++) {
    const s = out[4 * i]!;
    duneSq += s * s;
    const sh = out[4 * i + 1]!;
    if (sh > 0.5) {
      if (sh < minShade) minShade = sh;
      if (sh > maxShade) maxShade = sh;
    }
    if (out[4 * i + 2]! > maxGlint) maxGlint = out[4 * i + 2]!;
  }
  expect(Math.sqrt(duneSq / 4096)).toBeGreaterThan(0.08);
  expect(maxShade - minShade).toBeGreaterThan(0.15);
  expect(maxGlint).toBeGreaterThan(0.15);
});

it.runIf(able)('polishes fresh scratches on worn steel, streaks patina on copper roof, and sparkles sunlit snow', () => {
  const table = new MatterTable();
  table.add(KINDS['worn steel']());
  table.add(KINDS['copper roof']());
  table.add(KINDS.snow());
  table.add(FINISHES['oak bark']());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = f32(id.x % 64u);
  let y = f32(id.x / 64u);
  let nWall = vec3f(0.0, -1.0, 0.0);
  let steel = mat_at(0u, vec3f(x * 0.0005, 0.0, y * 0.0005), nWall, 0.0001, Cause(0.0, 0.5, 0.0, 0.5));
  let steelGlint = surfaceOptics.glint;
  let copper = mat_at(1u, vec3f(x * 0.03, 0.0, y * 0.03), nWall, 0.015, Cause(0.0, 0.5, 0.0, 0.5));
  let snow = mat_at(2u, vec3f(x * 0.012, y * 0.012, 0.0), vec3f(0.0, 0.0, 1.0), 0.011, Cause(0.0, 0.5, 1.0, 0.1));
  let snowGlint = surfaceOptics.glint;
  let bark = mat_at(3u, vec3f(x * 0.0008, 0.0, y * 0.0008), nWall, 0.0004, Cause(0.0, 0.5, 0.0, 0.5));
  result[id.x] = vec4f(steelGlint, copper.film_um, snowGlint, bark.shade);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(4096 * 4)], 4096);
  let maxSteelGlint = 0;
  let minCopper = 1e9;
  let maxCopper = 0;
  let snowSparkles = 0;
  let minBark = 9;
  let maxBark = 0;
  for (let i = 0; i < 4096; i++) {
    if (out[4 * i]! > maxSteelGlint) maxSteelGlint = out[4 * i]!;
    const cu = out[4 * i + 1]!;
    if (cu < minCopper) minCopper = cu;
    if (cu > maxCopper) maxCopper = cu;
    if (out[4 * i + 2]! > 0.3) snowSparkles++;
    const bk = out[4 * i + 3]!;
    if (bk < minBark) minBark = bk;
    if (bk > maxBark) maxBark = bk;
  }
  expect(maxSteelGlint).toBeGreaterThan(0.4);
  expect(maxCopper / Math.max(minCopper, 0.01)).toBeGreaterThan(1.8);
  expect(snowSparkles).toBeGreaterThan(80);
  expect(snowSparkles).toBeLessThan(800);
  expect(maxBark - minBark).toBeGreaterThan(0.15);
});
