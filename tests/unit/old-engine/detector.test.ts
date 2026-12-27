import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import detector from '../../../src/engine/light/sky/hash.wgsl?raw';

it.each([.5, 5, 9.9, 10, 50, 5000])('samples the Poisson moments at %f electrons', mu => {
  const n = mu < 10 ? 1024 : 16384;
  const code = detector.replaceAll('>> 16u', '/ 65536u').replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      let h = vec3u(pcg3d_sky(id.x,7123u,1u).xy,(2u*id.x+1u)*${2**31/n}u);
      result[id.x] = photon_count(${mu.toFixed(1)},h);
    }`;
  const output = new Float32Array(n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[output]});
  const mean = output.reduce((s,x) => s+x,0)/n;
  const variance = output.reduce((s,x) => s+(x-mean)**2,0)/n;
  expect(Math.abs(mean/mu-1)).toBeLessThan(.01);
  expect(Math.abs(variance/mu-1)).toBeLessThan(.04);
});

it.each([10, 64, 5000])('preserves integer ideal-counter moments at %i electrons', mu => {
  const n = 8192;
  const code = detector.replaceAll('>> 16u', '/ 65536u').replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      let counts = ideal_counts(vec3f(${mu}.0),vec2u(id.x%128u,id.x/128u),312u);
      for(var b=0u;b<3u;b++){ result[3u*id.x+b] = counts[b]; }
    }`;
  const output = new Float32Array(3*n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[output]});
  expect(output.every(x => x >= 0 && Number.isInteger(x))).toBe(true);
  const mean = output.reduce((s,x) => s+x,0)/output.length;
  const variance = output.reduce((s,x) => s+(x-mean)**2,0)/output.length;
  expect(Math.abs(mean-mu)).toBeLessThan(4*Math.sqrt(mu/output.length));
  expect(Math.abs(variance/mu-1)).toBeLessThan(.02);
});

it('inverts the Poisson distribution at means from ten up without a jump between draws', () => {
  const n = 801, step = .01, means = [10, 10.01, 40, 40.01];
  const code = detector.replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let z = vec3f((f32(id.x)-${(n-1)/2}.)*${step});
      result[2u*id.x] = poisson_quantile(vec3f(${means[0]}.),z).x;
      result[2u*id.x+1u] = poisson_quantile(vec3f(${means[1]}),z).x;
      result[2u*(id.x+${n}u)] = poisson_quantile(vec3f(${means[2]}.),z).x;
      result[2u*(id.x+${n}u)+1u] = poisson_quantile(vec3f(${means[3]}),z).x;
    }`;
  const out = new Float32Array(4*n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[out]});
  const phi = (z: number) => {
    let sum = z, term = z;
    for (let k=1; k<120; k++) { term *= z*z/(2*k+1); sum += term; }
    return .5+sum*Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  };
  for (const [m, mu] of [means[0]!, means[2]!].entries()) {
    let wrong = 0;
    for (let i=0; i<n; i++) {
      const z = (i-(n-1)/2)*step, u = phi(z), got = out[2*(i+m*n)]!;
      let k = 0, p = Math.exp(-mu), cdf = p;
      while (cdf < u && k < 200) { p *= mu/++k; cdf += p; }
      expect(Math.abs(got-k)).toBeLessThanOrEqual(1);
      wrong += Number(got!==k)*Math.exp(-z*z/2)*step/Math.sqrt(2*Math.PI);
      expect(Math.abs(out[2*(i+m*n)+1]!-got)).toBeLessThanOrEqual(1);
    }
    expect(wrong).toBeLessThan(.02);
  }
});
