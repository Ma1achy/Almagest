import { expect, it } from 'vitest';
import { substance } from '../../../../../src/core/physics/matter/substances';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { sections } from '../../../../../src/engine/simulate/matter/sections';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('gives shingle sunlit grit-filled gaps without pitch-black oil pools and gives scree faceted angular breaks', () => {
  const table = new MatterTable();
  table.add(KINDS.shingle(1));
  table.add(KINDS.scree(1));
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x / 4096u;
  let k = id.x % 4096u;
  let x = f32(k % 64u) * 0.004;
  let y = f32(k / 64u) * 0.004;
  let m = mat_at(row, vec3f(3.1 + x, 1.7 + y, 0.0), vec3f(0.0, 0.0, 1.0), 0.0008, Cause(0.0, 0.5, 1.0, 0.35));
  result[id.x] = vec4f(m.open, select(0.0, surfaceOptics.thinM, grainRank >= 0.0), m.n.x, m.n.y);
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(8192 * 4)], 8192);
  let shingleBlackOil = 0;
  let fineGritHits = 0;
  let screeFlatTilt = 0;
  for (let i = 0; i < 4096; i++) {
    const open = out[4 * i]!;
    const thinM = out[4 * i + 1]!;
    if (open < 0.08) shingleBlackOil++;
    if (thinM > 0 && thinM < 0.003) fineGritHits++;
    const s = 4096 + i;
    const tilt = Math.hypot(out[4 * s + 2]!, out[4 * s + 3]!);
    if (tilt > 0.12 && tilt < 0.65) screeFlatTilt++;
  }
  expect(shingleBlackOil / 4096).toBeLessThan(0.02);
  expect(fineGritHits).toBeGreaterThan(25);
  expect(screeFlatTilt / 4096).toBeGreaterThan(0.25);
});

it.runIf(able)('keeps flint chalk cortex patchy rather than a uniform white ring around every pebble', () => {
  const table = new MatterTable();
  table.add(sections.flint);
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3f(0.0, 0.0, 1.0);
  let ang = 6.2831853 * f32(id.x % 16u) / 16.0;
  var piece: Section;
  piece.row = 0u;
  piece.id = 100u + id.x / 16u;
  piece.part = 1.0;
  piece.sizeM = 0.05;
  piece.wear = 0.8;
  piece.radial = 0.96;
  piece.offsetM = vec3f(cos(ang), sin(ang), 0.0) * 0.024;
  let base = matter_of(unpack_material(0u), n);
  let m = throughRock(piece, base, flat_of(vec3f(0.0), n), n, 0.0002, Cause(0.0, 0.5, 1.0, 0.3));
  result[id.x] = m.share.w;
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(1024)], 1024);
  const bareEdges = out.filter(x => x < 0.1).length;
  const chalkEdges = out.filter(x => x > 0.5).length;
  expect(bareEdges / 1024).toBeGreaterThan(0.3);
  expect(chalkEdges / 1024).toBeGreaterThan(0.05);
});

it('builds woodland floor litter mostly from dry autumn leaves and twigs rather than bright green foliage', () => {
  const litter = groundRows(['leaves'], { seed: 1, gravity: 9.81, ageGyr: 2, air: true, rainMm: 800 })[0]!;
  const deadIndex = litter.sub.indexOf(substance('dead leaf'));
  expect(deadIndex).toBeGreaterThanOrEqual(0);
  expect(litter.share[deadIndex]!).toBeGreaterThanOrEqual(0.7);
});

it.runIf(able)('matches rock-look/blocks.ts rockFacets mathematically and produces jointed granite, hexagonal basalt columns, banded ice and T-junction mud cracks', () => {
  const table = new MatterTable();
  table.add(KINDS.granite(1));
  table.add(KINDS.basalt(1));
  table.add(KINDS['dry mud'](1));
  table.add(KINDS.ice(1));
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  let x = f32(k % 64u) * 0.03;
  let y = f32(k / 64u) * 0.03;
  let p = vec3f(1.2 + x, 0.8 + y, 0.4 + 0.5 * y);
  let fc = rockFacets(p, 0.24, 0.12, 71u, 0.28);
  let eps = 0.0005;
  let dfx = (rockFacets(p + vec3f(eps, 0.0, 0.0), 0.24, 0.12, 71u, 0.28).w - rockFacets(p - vec3f(eps, 0.0, 0.0), 0.24, 0.12, 71u, 0.28).w) / (2.0 * eps);
  let gr = mat_at(0u, p, vec3f(0.0, -1.0, 0.0), 0.002, Cause(0.0, 0.5, 0.0, 0.4));
  let ba = mat_at(1u, vec3f(1.2 + x, 0.8 + y, 0.0), vec3f(0.0, 0.0, 1.0), 0.002, Cause(0.0, 0.5, 1.0, 0.4));
  let md = mat_at(2u, vec3f(x * 0.35, y * 0.35, 0.0), vec3f(0.0, 0.0, 1.0), 0.0006, Cause(0.0, 0.5, 1.0, 0.2));
  let ic = mat_at(3u, vec3f(x * 0.8, y * 0.8, 0.0), vec3f(0.0, 0.0, 1.0), 0.003, Cause(0.0, 0.5, 1.0, 0.2));
  result[k] = vec4f(fc.x - dfx, select(0.0, 1.0, ba.open < 0.65), select(0.0, 1.0, md.open < 0.65), ic.share.x);
  result[4096u + k] = vec4f(fc.w, gr.open, gr.film_um, length(gr.n.xz));
}`;
  const out = runNative(shader, [table.words(EYE, 'surface'), new Float32Array(8192 * 4)], 4096);
  let interiorAgree = 0;
  let basaltJoints = 0;
  let mudCracks = 0;
  let minIceClear = 1;
  let maxIceClear = 0;
  let graniteJoints = 0;
  let lichenCovered = 0;
  let graniteOpen = 0;
  for (let i = 0; i < 4096; i++) {
    if (Math.abs(out[4 * i]!) < 0.01) interiorAgree++;
    if (out[4 * i + 1]! > 0.5) basaltJoints++;
    if (out[4 * i + 2]! > 0.5) mudCracks++;
    const iceClear = out[4 * i + 3]!;
    if (iceClear < minIceClear) minIceClear = iceClear;
    if (iceClear > maxIceClear) maxIceClear = iceClear;
    const g = 4096 + i;
    if (out[4 * g + 1]! < 0.75) graniteJoints++;
    if (out[4 * g + 2]! > 50) lichenCovered++;
    if (out[4 * g + 2]! < 1) graniteOpen++;
  }
  expect(interiorAgree / 4096).toBeGreaterThan(0.8);
  expect(basaltJoints).toBeGreaterThan(40);
  expect(graniteJoints).toBeGreaterThan(20);
  expect(mudCracks).toBeGreaterThan(40);
  expect(maxIceClear - minIceClear).toBeGreaterThan(0.25);
  expect(lichenCovered).toBeGreaterThan(30);
  expect(graniteOpen).toBeGreaterThan(1000);
});
