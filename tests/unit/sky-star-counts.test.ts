import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import sky from '../../src/shaders/photometric/sky-and-lensing/sky-layers.wgsl?raw';

it('inverts the Gaia counts at each magnitude edge for both release sightlines', () => {
  const code = `
    ${sky.slice(sky.indexOf('fn star_counts'), sky.indexOf('fn foreground_stars'))}
    @group(0) @binding(0) var<storage,read_write> ranks:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u) {
      let counts = star_counts(select(26.1,68.6,id.x>=6u));
      ranks[id.x] = star_magnitude(ranks[id.x],counts);
    }`;
  const ranks = new Float32Array([409,1718,5913,9859,15654,23906,81,281,719,1101,1694,2967]);
  const exec = new WgslExec(new WgslParser().parse(code));
  exec.dispatchWorkgroups('main', ranks.length, { 0: [ranks] });
  const edges = [14,16,18,19,20,21];
  ranks.forEach((mag, i) => expect(mag).toBeCloseTo(edges[i % 6]!, 3));
});
