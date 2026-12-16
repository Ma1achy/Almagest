import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/stellar-field.wgsl?raw';
import common from '../../src/shaders/photometric/dust-volume-common.wgsl?raw';
import deposit from '../../src/shaders/photometric/dust-volume-deposit.wgsl?raw';

function evaluate(source: string, body: string, count: number) {
  const code = source + `
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let i = gid.x;
      ${body}
    }`;
  const result = new Float32Array(count);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', count, {0: [result]});
  return result;
}

it('preserves a thin emitting sheet even when narrower than a voxel', () => {
  const sheet = field.match(/fn sheet[\s\S]*?\n}/)![0];
  for (const dz of [.01,.05,.25]) {
    const line = evaluate(sheet, `
      let dz = ${dz};
      result[i] = dz * sheet((f32(i)-31.75)*dz, .02, dz);
    `, 64);
    expect(line.reduce((a,b) => a+b)).toBeCloseTo(1, 5);
  }
});

it('resolves the disc inside and reaches the full polar radius outside', () => {
  const aspect = common.match(/fn dv_aspect[\s\S]*?\n}/)![0];
  const ratios = evaluate('fn dv_zr(l: u32) -> f32 { return .25; }\n' + aspect,
    'result[i] = dv_aspect(i,true);', 6);
  expect(Array.from(ratios)).toEqual([.5,.5,.5,.5,1,2]);
});

it('tapers the finite stellar cell to zero without changing the dust law', () => {
  const weight = deposit.match(/fn cell_weight[\s\S]*?\n}/)![0];
  const values = evaluate(weight, 'result[i] = cell_weight(f32(i%3u)*2.75, i<3u);', 6);
  expect(Array.from(values.slice(0,3))).toEqual([1,.25,0]);
  for (let i = 0; i < 3; i++) expect(values[3+i]).toBeCloseTo(Math.exp(-1.375*i),6);
});
