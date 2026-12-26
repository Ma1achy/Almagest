import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { source } from '../../src/engine/film/pass';
import { shaderFunction } from './glow-probe';

it('keeps the light in a moving film chord independent of a sun outside it', () => {
  const shader = source.slice(source.indexOf('@group(0) @binding(0) var<uniform> cfg:'), source.indexOf('fn meterAperture'));
  const sums = source.slice(source.indexOf('fn row_pixel'), source.indexOf('fn extendedChord'));
  const code = shader + sums + shaderFunction(source, 'extendedChord') + `
@group(0) @binding(5) var<storage, read> cases: array<vec4f>;
@compute @workgroup_size(1) fn test(@builtin(global_invocation_id) id: vec3u) {
  let c = cases[id.x];
  let x = c.x; let r = c.y; let flux = c.z>0.;
  dst[id.x] = row_sum(x-r,x+r,0,flux);
}`;
  const run = new WgslExec(new WgslParser().parse(code));
  for (const width of [17, 32]) for (const flux of [false, true]) {
    const cfg = new Float32Array(4096);
    cfg.set([width,1,1,1,1,0,1]);
    cfg[1006*4+2] = 1;
    const pixels = Array.from({ length: width }, (_, x) => x === 1 ? [1e14,1e10,1e9,1e13] : [x+1,1,8,2]);
    const src = Float32Array.from(pixels.flat()), rows = new Float32Array(src.length);
    const cases = Array.from({ length: 41 }, (_, i) => [i*.75, [0,.25,1,2.75,4.5,9][i%6]!, Number(flux),0]);
    const data = Float32Array.from(cases.flat()), out = new Float32Array(data.length);
    run.dispatchWorkgroups(flux ? 'prefix_flux' : 'prefix_rows', 1, { 0: [cfg,src,rows] });
    run.dispatchWorkgroups('test', cases.length, { 0: [cfg,src,out,new Float32Array(4),rows,data] });
    cases.forEach(([x,r], i) => {
      for (let c=0; c<4; c++) {
        const expected = pixels.reduce((s, rgb, j) => s + rgb[c]! * Math.max(0, Math.min(j+1,x!+r!) - Math.max(j,x!-r!)),0);
        expect(Math.abs(out[4*i+c]! - expected), `${width} ${flux} ${x} ${r} ${c}`).toBeLessThan(1e-6 * Math.max(1,expected));
      }
    });
  }
});
