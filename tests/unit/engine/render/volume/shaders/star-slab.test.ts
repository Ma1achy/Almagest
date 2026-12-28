import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../../../../../src/engine/render/volume/shaders/stellar-field.wgsl?raw';

const fn = (name: string) => source.match(new RegExp(`fn ${name}\\((.*\\}\\n|[\\s\\S]*?\\n\\}\\n)`))![0];

it('averages an exponential layer over any height of sample', () => {
  const h = .3, cases = [0, .001, .1, .4, 2].flatMap(z => [0, 1e-6, .01, .2, 1, 5].map(dz => [z, dz] as const));
  const data = new Float32Array(cases.flatMap(([z, dz]) => [z, dz, 0, 0]));
  const code = `${fn('less_than_one')}${fn('slab')}
@group(0) @binding(0) var<storage, read_write> at: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) { at[gid.x] = vec4f(slab(at[gid.x].x, .3, at[gid.x].y), 0., 0., 0.); }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', cases.length, { 0: [data] });
  const below = (z: number) => z < 0 ? .5 * Math.exp(z / h) : 1 - .5 * Math.exp(-z / h);
  cases.forEach(([z, dz], i) => {
    const want = dz < 1e-4 ? Math.exp(-z / h) / (2 * h) : (below(z + dz / 2) - below(z - dz / 2)) / dz;
    expect(Math.abs(data[4 * i]! / want - 1)).toBeLessThan(2e-3);
  });
});
