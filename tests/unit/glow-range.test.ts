import { plot, save } from './glow-plot';
import sky from '../../src/engine/points/shaders/scene-tiles.wgsl?raw';
import spots from '../../src/engine/surface/points-draw.wgsl?raw';
import loose from '../../src/engine/surface/loose-draw.wgsl?raw';
import { expect, it } from 'vitest';
import packed from '../../src/engine/volume/shaders/packed-light.wgsl?raw';
import { source as film } from '../../src/engine/film/pass';
import look from '../../src/engine/camera/shaders/look.wgsl?raw';
import { hueError, probe, shaderFunction } from './glow-probe';

const colour = [1, .56, .14];
const steps = Array.from({ length: 113 }, (_, i) => 10 ** (i / 8 - 5));
const inputs = steps.flatMap(top => colour.map((_, c) => colour.map((_, i) => top * colour[(c + i) % 3]!)));

it('retains colour when the packed exponent fills, including the sign bit of green', () => {
  const light = inputs.map(rgb => rgb.map(x => x * 2 ** 76));
  const back = probe(packed, 'vec4f(unpack_light(pack_light(sample.xyz)),0)', light);
  expect(Math.max(...back.map((v, i) => hueError(v.slice(0, 3), light[i]!)))).toBeLessThan(2);
});

it('keeps the four film records together at the reduction limit', () => {
  const pixels = steps.map(x => [...colour, .35].map(y => x * y * 1e30 / 10));
  const cfg = new Float32Array(4096);
  cfg.set([pixels.length, 1, 1, 1, 10, 0, 1]);
  cfg[1006*4+2] = 1;
  const text = film.slice(film.indexOf('fn validFlux'), film.indexOf('fn meterAperture'));
  const back = probe(`@group(0) @binding(1) var<storage,read> cfg: array<vec4f>;
    @group(0) @binding(2) var<storage,read> src: array<vec4f>;
    fn idx(p: vec2i) -> i32 { return p.x; }` + shaderFunction(film, 'um') + text, 'radiance(vec2i(i32(id.x),0))', pixels, [cfg, Float32Array.from(pixels.flat())]);
  expect(Math.max(...back.map((v, i) => hueError(v, pixels[i]!)))).toBeLessThan(.001);
});

it('holds a capped screen contribution within finite half range', () => {
  const code = packed + look.slice(look.indexOf('const SCREEN_MOST'), look.indexOf('fn given')) + shaderFunction(look, 'given');
  for (const limit of [0, 300, 1e9]) {
    const back = probe(code.replaceAll('look.q2.w', limit.toFixed(1)), 'vec4f(given(sample.xyz),0)', inputs);
    expect(Math.max(...back.flat())).toBeLessThanOrEqual(65504);
    expect(Math.max(...back.map((v, i) => hueError(v.slice(0, 3), inputs[i]!)))).toBeLessThan(.001);
  }
});

it('shares half range across glints and the smooth sky', () => {
  for (const text of [sky,spots,loose]) expect(text).toContain('fit_light(');
  const back = probe(packed, 'vec4f(fit_light(sample.xyz,65504.),0)', inputs);
  expect(Math.max(...back.map((v, i) => hueError(v.slice(0, 3), inputs[i]!)))).toBeLessThan(.001);
});

it('sweeps an exposed sun, a near point and a glint past the two ceilings', () => {
  const faults = ['version,stage,peak,red,green,blue,hue_error_levels'];
  const labels: [number,string][] = [-5,-3,-1,1,3,5,7,9].map(k=>[(k+5)*8,String(k)]);
  const measure = (name: string, version: string, rows: number[][], output: number[][]) =>
    steps.map((_,i)=>Math.max(...[0,1,2].map(c=>{
      const v = output[i*3+c]!.slice(0,3), want = rows[i*3+c]!;
      const error = hueError(v,want);
      if (error>3 || !v.every(x=>x>=0 && Number.isFinite(x)))
        faults.push([version,name,Math.max(...want),...want,error].join(','));
      return error;
    })));
  const panels = (['Packed word','Half float','Sun at 60 arcsec per pixel'] as const).map((name,i)=>{
    // source: auto-exposure-hist.wgsl, L = 1.08e-4 times nMgy per square arcsecond.
    const unit = [2**76,1,60**2/1.08e-4][i]!;
    const rows = inputs.map(v=>v.map(x=>x*unit));
    const expression = i===1 ? 'vec4f(fit_light(sample.xyz,60000.),0)' : 'vec4f(unpack_light(pack_light(sample.xyz)),0)';
    const old = packed.replace('if (e >= 76) { bands = fit_light(bands,255.); }','');
    const before = measure(name,'before',rows,probe(old,i===1 ? 'vec4f(min(sample.xyz,vec3f(60000)),0)' : expression,rows));
    const after = measure(name,'after',rows,probe(packed,expression,rows));
    expect(Math.max(...after)).toBeLessThan(2);
    if (i<2) expect(Math.max(...before)).toBeGreaterThan(200);
    const limit = i===2 ? 1 : 240;
    return {title:name,note:'Peak-normalised hue error (levels of 255) by log₁₀ '+['peak / 2⁷⁶ nMgy','input','luminance in cd/m²'][i],
      range:[0,limit] as [number,number],ticks:[0,limit/2,limit],labels,
      lines:[['Before',before],['After',after]] as [string,number[]][]};
  });
  plot('glow-colour','Colour over fourteen decades','Worst of three rotations of (1, 0.56, 0.14). Coincident curves show the new trace on top.', panels);
  save('glow-colour-faults.csv',faults.join('\n'));
});
