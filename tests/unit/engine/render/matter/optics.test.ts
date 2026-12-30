import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { fragments, sections } from '../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('gives wet stone a sharp clearcoat skin and darkens porous stone more than dense stone', () => {
  const table = new MatterTable();
  table.add(sections.sandstone);
  table.add(sections.flint);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 2u;
  let wet = f32(id.x % 2u);
  let n = vec3f(0.0, 0.0, 1.0);
  let p = vec3f(0.05, 0.05, 0.0);
  let r = unpack_material(row);
  let c = Cause(0.0, 0.5, 1.0, 0.2);
  surfaceWeather = vec2f(wet, 0.0);
  let base = mat_aged(r, mat_young(r, p, n, 0.0005, c), p, 0.0005, c);
  let m = surfaceMaterial(r, p, n, 0.0005, base);
  surfaceWeather = vec2f(0.0);
  let s = matter_skin(m);
  let sun = normalize(vec3f(-0.7, 0.0, 0.714));
  let eye = normalize(2.0 * dot(s.coat_n, sun) * s.coat_n - sun);
  let glint = matter_sun(s, sun, 0.005, eye);
  out[id.x] = vec4f(s.sent.x, s.coat, s.coat_rough, glint.x);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(16)], 4);
  const sandDry = out.slice(0, 4), sandWet = out.slice(4, 8), flintDry = out.slice(8, 12), flintWet = out.slice(12, 16);
  expect(sandDry[1]).toBe(0);
  expect(sandWet[1]).toBeGreaterThan(0.7);
  expect(sandWet[2]).toBeLessThan(0.15);
  expect(sandWet[3]!).toBeGreaterThan(sandDry[3]! * 2);
  expect(flintWet[3]!).toBeGreaterThan(flintDry[3]! * 2);
  expect(sandWet[0]! / sandDry[0]!).toBeLessThan(flintWet[0]! / flintDry[0]!);
});

it.runIf(able)('transmits subsurface light in quartz and thin margins while keeping opaque stone dark past the terminator', () => {
  const table = new MatterTable();
  table.add(fragments(sections.quartz));
  table.add(sections.basalt);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 64u;
  let k = id.x % 64u;
  let p = vec3f(f32(k % 8u) * 0.009 + 0.01, f32(k / 8u) * 0.009 + 0.01, 0.0);
  let n = vec3f(0.0, 0.0, 1.0);
  let r = unpack_material(row);
  let c = Cause(0.0, 0.5, 1.0, 0.3);
  let base = mat_aged(r, mat_young(r, p, n, 0.0005, c), p, 0.0005, c);
  let m = surfaceMaterial(r, p, n, 0.0005, base);
  let s = matter_skin(m);
  let side = normalize(cross(s.n, vec3f(0.0, 1.0, 0.0)));
  let behind = normalize(side * 0.995 - s.n * 0.1);
  let back = matter_sun(s, behind, 0.005, s.n);
  out[id.x] = vec4f(s.wrap, s.subsurface.x, s.through.x, back.x);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(512)], 128);
  const quartzWrap = Array.from({ length: 64 }, (_, i) => out[4 * i]!);
  const quartzThrough = Array.from({ length: 64 }, (_, i) => out[4 * i + 2]!);
  const quartzBack = Array.from({ length: 64 }, (_, i) => out[4 * i + 3]!);
  const basaltWrap = Array.from({ length: 64 }, (_, i) => out[256 + 4 * i]!);
  const basaltBack = Array.from({ length: 64 }, (_, i) => out[256 + 4 * i + 3]!);
  expect(Math.max(...quartzWrap)).toBeGreaterThan(0.15);
  expect(Math.max(...quartzThrough)).toBeGreaterThan(0.01);
  expect(Math.max(...quartzBack)).toBeGreaterThan(0.002);
  const medianBasaltBack = basaltBack.sort((a, b) => a - b)[32]!;
  expect(medianBasaltBack).toBeLessThan(0.0005);
  expect(basaltWrap.sort((a, b) => a - b)[32]!).toBeLessThan(0.01);
});

it.runIf(able)('lights upward faces cooler than downward faces and keeps individual crystal glints energy-conserving', () => {
  const table = new MatterTable();
  table.add(sections.granite);
  table.add(KINDS.shingle());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < 2u) {
    let up = vec3f(0.0, 0.0, 1.0);
    let n = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, -1.0), id.x == 1u);
    let sky = vec3f(0.35, 0.48, 0.72);
    let ground = vec3f(0.28, 0.21, 0.14);
    let amb = hemisphereAmbient(n, up, sky, ground);
    out[id.x] = vec4f(amb, 0.0);
    return;
  }
  let k = id.x - 2u;
  let r = unpack_material(0u);
  let n = vec3f(0.0, 0.0, 1.0);
  let p = vec3f(f32(k % 16u), f32(k / 16u), 0.0) * 0.0021;
  let c = Cause(0.0, 0.5, 1.0, 0.2);
  let base = mat_aged(r, mat_young(r, p, n, 0.0002, c), p, 0.0002, c);
  let m = surfaceMaterial(r, p, n, 0.0002, base);
  let s = matter_skin(m);
  let sun = normalize(vec3f(-0.7, 0.3, 0.65));
  let eye = normalize(vec3f(0.1, -0.4, 0.91));
  let lit = matter_sun(s, sun, 0.005, eye);
  out[id.x] = vec4f(s.glint, s.glint_rough, lit.x, s.open);
}`;
  const count = 258;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(4 * count)], count);
  const top = out.slice(0, 3), bottom = out.slice(4, 7);
  expect(top[2]! / top[0]!).toBeGreaterThan(bottom[2]! / bottom[0]!);
  const glints = Array.from({ length: 256 }, (_, i) => out[8 + 4 * i]!);
  const lits = Array.from({ length: 256 }, (_, i) => out[8 + 4 * i + 2]!).sort((a, b) => a - b);
  expect(Math.max(...glints)).toBeGreaterThan(0.5);
  expect(lits[255]!).toBeGreaterThan(lits[128]! * 1.8);
});

it.runIf(able)('matches shaded and shadow-probe height surfaces on sectioned sandstone and limestone pebbles', () => {
  const table = new MatterTable();
  table.add(fragments(sections.sandstone));
  table.add(fragments(sections.limestone));
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 64u;
  let k = id.x % 64u;
  let p = vec3f(f32(k % 8u) * 0.011 + 0.01, f32(k / 8u) * 0.011 + 0.01, 0.0);
  let n = vec3f(0.0, 0.0, 1.0);
  let r = unpack_material(row);
  let c = Cause(0.0, 0.5, 1.0, 0.3);
  heightOnly = false;
  let _a = mat_young(r, p, n, 0.0005, c);
  let fullH = heightM;
  heightOnly = true;
  let _b = mat_young(r, p, n, 0.0005, c);
  let shadowH = heightM;
  heightOnly = false;
  out[id.x] = abs(fullH - shadowH);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(128)], 128);
  expect(Math.max(...out)).toBeLessThan(2e-4);
});
