import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { populationWeights } from '../../src/photometric/scene/stellar-partition';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../src/photometric/types';
import cull from '../../src/shaders/photometric/tile-cull-count.wgsl?raw';

it('conserves the population budget across resolution and binary and cluster fades', () => {
  const code = `
    ${cull.match(/fn partition_flux[\s\S]*?\n}/)![0]}
    @group(0) @binding(0) var<storage, read_write> data: array<vec4f>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let i = gid.x;
      let parts = partition_flux(vec3f(data[i].x), data[i].y);
      data[i] = vec4f(parts[0].x, parts[1].x, 0., 0.);
    }`;
  const catalogue = (lum: number[]) => {
    const a = new Float32Array(stride * lum.length);
    lum.forEach((l,i) => a[i*stride+Word.log_amp] = Math.log(Math.expm1(l)));
    return a;
  };
  const luminosities = [3, 7, 1, .25, .5];
  const base = catalogue(luminosities.slice(0,2)), cells = catalogue(luminosities.slice(2));
  for (const fade of [0, .25, 1]) {
    const weights = populationWeights(10, base, cells, Float32Array.of(1,1,fade,fade,fade), 0, 5);
    const data = new Float32Array(20);
    luminosities.forEach((l,i) => data.set([l * weights[i]!, i/4], i*4));
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 5, {0: [data]});
    let resolved = 0, unresolved = 0;
    luminosities.forEach((l,i) => {
      expect(data[i*4]).toBeCloseTo(l * weights[i]! * i/4, 6);
      resolved += data[i*4]!;
      unresolved += data[i*4+1]!;
    });
    expect(resolved + unresolved).toBeCloseTo(10, 6);
  }
});
