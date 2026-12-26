import { expect, it } from 'vitest';
import meter from '../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import look from '../../src/engine/light/sky/look.wgsl?raw';
import common from '../../src/engine/camera/shaders/look-common.wgsl?raw';
import telescope from '../../src/engine/camera/shaders/telescope.wgsl?raw';
import { hueError, probe, shaderFunction } from './glow-probe';

const stops = Array.from({length:113}, (_,i) => 10**(i/8-5));

it('shares the Q64.32 range before distributing a star over the pixels', () => {
  const code = ['finite','flux','flux3','deposit_flux'].map(k=>shaderFunction(telescope,k)).join('');
  const rows = stops.map(v => [v*2**64, v*2**63, v*2**62]);
  const back = probe(code,'vec4f(deposit_flux(sample.xyz),0)',rows);
  expect(Math.max(...back.flat())).toBeLessThan(2**64);
  expect(Math.max(...back.map((v,i)=>hueError(v.slice(0,3),rows[i]!)))).toBeLessThan(.001);
  expect(shaderFunction(telescope,'deposit')).toContain('deposit_flux(star.fluxNmgy)');
});

it('exposes between finite endpoints in stops even if their ratio would overflow', () => {
  const code = shaderFunction(meter,'exposure_step');
  const ways = [[0,1],[1,0],[1e-24,1e24],[1e24,1e-24],[1e-5,1e9]];
  for (const [a,b] of ways) {
    const rows = Array.from({length:65},(_,i)=>[a!,b!,i/64]);
    const back = probe(code,'vec4f(exposure_step(sample.x,sample.y,sample.z))',rows);
    back.forEach(([v],i)=>{
      const exact = a && b ? a**(1-i/64)*b**(i/64) : b!;
      expect(Math.abs(v!-exact)).toBeLessThan(1e-5*Math.max(exact,1e-30));
    });
  }
});

it('evaluates the toe and sky stretch on both sides of f32 square overflow', () => {
  const rows = stops.flatMap(x=>[x,x*1e19].map(y=>[y-.1,.035,45,1/.9]));
  const back = probe(shaderFunction(look,'stretch_light'),'vec4f(stretch_light(sample.x,sample.y,sample.z,sample.w))',rows);
  for (const [i,[d,e,k,f]] of rows.entries()) {
    const value = Math.asinh(.5*(d!+Math.hypot(d!,e!))*k!*f!)/Math.asinh(k!);
    expect(back[i]![0]).toBeCloseTo(value,4);
  }
});

it('preserves the finite film shoulder when a square would overflow', () => {
  const params = new Float32Array(80);
  params.set([1,0,0,0,0,1,0,0,0,0,1,0,2.51,.03,2.43,.59,.14,1],32);
  const rows = stops.flatMap(v=>[v,v*1e19].map(x=>[x,x*.5,x*.25]));
  const text = common + '@group(0) @binding(1) var<uniform> look: LookUniform;\n'
    + shaderFunction(look,'film_inside') + shaderFunction(look,'curved_film');
  const back = probe(text,'vec4f(curved_film(sample.xyz,look),0)',rows,[params]);
  rows.forEach((v,i)=>v.forEach((x,j)=>{
    const expected = Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14));
    expect(back[i]![j]).toBeCloseTo(expected,5);
  }));
});
