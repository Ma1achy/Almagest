import { expect, it } from 'vitest';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { groundPhaseWgsl, groundRows } from '../../../../../src/engine/render/matter/surface/ground';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { able, runNative } from '../../../helpers/native';

const probe = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> readings: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(vec2f(groundPhase(id.x)) * (10.0 / 4294967296.0), 0.0);
  let n = vec3f(0,0,1);
  let c = Cause(0.0,0.5,1.0,0.0);
  let rows = vec4u(0u,1u,NO_ROW,NO_ROW);
  let w = vec4f(0.75,0.25,1.0,0.0);
  let fp = 0.0001;
  let loose = mat_at(1u,p,n,fp,c);
  let rise = heightM;
  let near = mat_mixed(rows,w,p,n,fp,c);
  let high = heightM;
  let distant = mat_at(1u,p,n,10.0,c);
  let far = mat_mixed(rows,w,p,n,10.0,c);
  let back = mat_mixed(rows.yxzw,w.yxzw,p,n,fp,c);
  readings[id.x] = vec4f((near.rough-loose.rough)/(1.0-loose.rough),far.rough-mix(1.0,distant.rough,w.y),near.rough-back.rough,select(0.0,high-rise,near.rough==loose.rough));
}`;

it.runIf(able)('keeps the scattered shingle whole, in either order, with the same area at a distance', () => {
  const table = new MatterTable();
  table.add({ ...KINDS.soil(7), rough: 1 });
  table.add({ ...KINDS.shingle(4), rough: 0 });
  const count = 4096;
  const data = runNative(probe, [table.words(EYE), new Float32Array(4 * count)], count);
  const channel = (k: number) => data.filter((_, i) => i % 4 === k);
  const near = channel(0);
  expect(near.filter(x => x > .01 && x < .99).length).toBeLessThan(count / 20);
  expect(near.reduce((a, b) => a + b) / count).toBeCloseTo(.75, 1);
  expect(Math.max(...channel(2).map(Math.abs))).toBeLessThan(.00001);
  expect(Math.max(...channel(3).map(Math.abs))).toBeLessThan(.00001);
  expect(Math.max(...channel(1).map(Math.abs))).toBeLessThan(.00001);
});

it.runIf(able)('fills a low joint before the ridge at equal supplied shares', () => {
  const table = new MatterTable();
  table.add(KINDS.limestone());
  table.add(KINDS.soil(7));
  const code = probe.slice(0, probe.indexOf('  let rows')) + `
  var rock = contactOf(unpack_material(0u));
  let fine = contactOf(unpack_material(1u));
  rock.heightM = -rock.depthM;
  let hollow = contactShare(rock,fine,0.5,p,0.001);
  rock.heightM = rock.depthM;
  let ridge = contactShare(rock,fine,0.5,p,0.001);
  readings[id.x] = vec4f(hollow,ridge,0.0,0.0);
}`;
  const data = runNative(code, [table.words(EYE), new Float32Array(400)], 100);
  const more = data.filter((x, i) => i % 4 === 0 && x > data[i + 1]!);
  expect(more.length).toBeGreaterThan(0);
  for (let i = 0; i < data.length; i += 4) expect(data[i]).toBeGreaterThanOrEqual(data[i + 1]!);
});

it.runIf(able)('returns the supplied area at six contacts from a resolved grain to a kilometre pixel', () => {
  const pairs = [
    ['seabed sand', 'shingle'], ['limestone','scree'], ['soil','leaves'],
    ['granite','snow'], ['soil','shingle'], ['sandstone','dune sand'],
  ] as const;
  const table = new MatterTable();
  const widths = [0.0001, 0.001, 0.002, 0.004, 0.008, 0.01, 0.016, 0.032, 0.064, 0.1, 0.128, 0.256, 1, 10, 100, 1000];
  const inputs = Float32Array.from(pairs.flatMap(([a,b],i) => {
    const rows = groundRows([a,b], { seed: i + 1, gravity: 9.81, ageGyr: 2, rainMm: 1, air: true });
    const first = table.add(rows[0]!), second = table.add(rows[1]!);
    return [.1,.25,.5,.75,.9].flatMap(share => widths.flatMap(fp => [first,second,share,fp]));
  }));
  const code = matterCode() + groundPhaseWgsl + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> means: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = inputs[id.x];
  let n = vec3f(0,0,1);
  let c = Cause(0.0,0.5,1.0,0.5);
  let a = unpack_material(u32(g.x));
  let b = unpack_material(u32(g.y));
  var mean = 0.0;
  for (var i = 0u; i < 2048u; i++) {
    let p = vec3f(vec2f(groundPhase(i)) * (20.0 / 4294967296.0), 0.0);
    let one = mat_at(u32(g.x),p,n,g.w,c);
    let left = contactOf(a);
    let two = mat_at(u32(g.y),p,n,g.w,c);
    let right = contactOf(b);
    mean += contactShare(left,right,g.z,p,g.w);
  }
  means[id.x] = mean / 2048.0;
}`;
  const count = inputs.length / 4;
  const means = runNative(code, [table.words(EYE, 'surface'), inputs, new Float32Array(count)], count);
  for (const [i, mean] of means.entries()) {
    const label = pairs[Math.floor(i / (widths.length * 5))]!.join('/') + ' ' + inputs[4*i+3] + ' ' + inputs[4*i+2];
    // source: the existing shingle area test's half decimal-place interval, applied to all pairs and footprints
    expect.soft(Math.abs(mean - inputs[4*i+2]!),label).toBeLessThan(.05);
  }
});

