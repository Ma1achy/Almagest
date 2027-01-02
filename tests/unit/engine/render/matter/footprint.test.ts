import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('resolves biotite at one grain per pixel and removes the second ripple harmonic above Nyquist', () => {
  const table = new MatterTable();
  table.add(KINDS.granite());
  const sand = KINDS['seabed sand']();
  sand.layers.relief.regularity = 1;
  sand.layers.pieces.regularity = 1;
  table.add({ ...sand, reliefM: 0, own: sand.own.map((x,i) => i === 2 ? 0 : x) });
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = f32(id.x) / 1024.0;
  let n = vec3f(0,0,1);
  let cause = Cause(0,0.5,1,0);
  let rock = mat_at(0u,vec3f(x,0,0),n,1.0 / 176.0,cause);
  let pitchM = unpack_material(1u).own[4];
  let p = vec3f(x * pitchM,0,0);
  let wave = mat_at(1u,p,n,pitchM / 3.0,cause);
  let phase = x * 6.2831853;
  pixelAcrossM = vec3f(pitchM / 8.0,0,0);
  pixelDownM = vec3f(0,pitchM,0);
  let along = mat_at(1u,p,n,pitchM,cause);
  let swap = pixelAcrossM;
  pixelAcrossM = pixelDownM.yxz;
  pixelDownM = swap.yxz;
  let across = mat_at(1u,p,n,pitchM,cause);
  results[id.x] = vec4f(rock.share.w, -wave.n.x / wave.n.z * vec2f(cos(phase), cos(2.0 * phase)), abs(along.n.x) - abs(across.n.x));
}`;
  const data = runNative(code, [table.words(EYE, 'surface'), new Float32Array(4096)], 1024);
  const band = (k: number) => data.filter((_,i) => i % 4 === k);
  const mean = (k: number) => band(k).reduce((sum,x) => sum + x, 0) / 1024;
  expect.soft(Math.max(...band(0))).toBeGreaterThan(.5);
  expect.soft(mean(0)).toBeCloseTo(.1, 1);
  expect.soft(mean(3)).toBeGreaterThan(.05);
  expect.soft(mean(1)).toBeGreaterThan(.04);
  expect.soft(Math.abs(mean(2))).toBeLessThan(.0001);
});

it.runIf(able)('integrates facet tilt at one crystal per pixel and respects the direction of the saw cut', () => {
  const table = new MatterTable();
  table.add({ ...KINDS.snow(), reliefM: 0 });
  table.add(KINDS.planks());
  const shader = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(0.22, f32(id.x) / 4096.0, 0.0);
  let n = vec3f(0,0,1);
  let cause = Cause(0,0.5,1,0);
  let snow = unpack_material(0u);
  let sample = mat_crystal(snow,p,n,snow.piece.x,cause);
  let plank = unpack_material(1u);
  let fineM = plank.own[0] / 8.0;
  let coarseM = plank.own[0] * 4.0;
  pixelAcrossM = vec3f(coarseM,0,0);
  pixelDownM = vec3f(0,fineM,0);
  let along = mat_sawn(plank,p,n,coarseM,cause);
  pixelAcrossM = vec3f(fineM,0,0);
  pixelDownM = vec3f(0,coarseM,0);
  let across = mat_sawn(plank,p,n,coarseM,cause);
  results[id.x] = vec4f(sample.n.z, sample.rough - snow.rough,abs(along.share.y - 0.225),abs(across.share.y - 0.225));
}`;
  const data = runNative(shader, [table.words(EYE,'surface'), new Float32Array(4096)],1024);
  const mean = (k: number) => data.filter((_,i) => i % 4 === k).reduce((a,b) => a + b) / 1024;
  expect.soft(mean(0)).toBeCloseTo(1,5);
  expect.soft(mean(1)).toBeGreaterThan(.05);
  expect.soft(mean(2)).toBeGreaterThan(mean(3) + .04);
});
