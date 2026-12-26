import { plot, save } from './glow-plot';
import pyramid from '../../src/engine/camera/shaders/telescope-pyramid.wgsl?raw';
import { expect, it } from 'vitest';
import bright from '../../src/engine/camera/shaders/telescope-bright.wgsl?raw';
import wings from '../../src/engine/camera/shaders/telescope-wings.wgsl?raw';
import { wingCells } from '../../src/engine/gpu/telescope-wings';
import { hueError, probe, shaderFunction } from './glow-probe';

const body = shaderFunction(bright,'extractBrightStars')
  .replaceAll('id:', 'invocation:').replaceAll('id.x','invocation.x').replace('atomicAdd(&brightList.count, 1u)','occupied');
const functions = ['isFiniteF32','cleanFlux3','stellar_weight','gather_share','footprint_transmission']
  .map(k=>shaderFunction(bright,k)).join('')
  .replace('textureLoad(layer_dist,q,0).x','select(0.,1.,q.x>=5)')
  .replace('textureLoad(layer_through,q,0).rgb','vec3f(0.)');
const code = bright.slice(bright.indexOf('struct BrightExtractParams'),bright.indexOf('struct BrightListRW')) + `
struct Prim { mu_qmax: vec4f, a_row2: vec4f, flux_arch: vec4f }
struct List { items: array<BrightStar,1> }
struct Obs { counts_pad: vec4u, screen_cfg: vec4f, reserved0: vec4f, layer_cfg: vec4f, k_ext_flags: vec4f, flux_cfg: vec4f }
var<private> obs: Obs;
var<private> cfg: BrightExtractParams;
var<private> brightList: List;
var<private> proj_prims: array<Prim,1>;
var<private> tile_bounds: array<vec4u,1>;
var<private> occupied: u32;
var<private> body_on: bool;
fn has_layer(o: Obs) -> bool { return body_on; }
fn dvTauAt(x: f32,y: f32,z: f32) -> f32 { return select(0.,1.,x>=5.); }
fn white_span(f: f32) -> f32 { return 1.; }
fn footprint_gain(p: vec2f, r: i32, c: bool) -> vec3f { return vec3f(1); }
fn pickActiveRadius(s: f32) -> u32 { return 4u; }
` + functions + body + `
fn transfer(sample: vec4f) -> vec4f {
  cfg.size = vec2u(10); cfg.count = 1u; cfg.maxBright = 1u; cfg.thresh = 8.;
  occupied = u32(sample.z);
  body_on = sample.w>0.;
  obs.counts_pad.z = 1u; obs.flux_cfg.x = 1.; obs.reserved0.y = 1.;
  obs.k_ext_flags = vec4f(.2,.4,.8,0);
  tile_bounds[0].w = 2u;
  proj_prims[0].mu_qmax = vec4f(sample.x+.5,4.5,0.,8.);
  proj_prims[0].a_row2.w = 5.;
  proj_prims[0].flux_arch = vec4f(sample.y*vec3f(1,.5,.25),0);
  brightList.items[0].flux = vec4f(0);
  extractBrightStars(vec3u(0));
  let left = select(proj_prims[0].flux_arch.x,0.,proj_prims[0].mu_qmax.w<0.);
  return vec4f(brightList.items[0].flux.xyz,left);
}`;

it('moves a star through a coloured dust edge, a body, the threshold and the last slot', () => {
  const rows = [0,1].flatMap(body=>[0,1].flatMap(full=>Array.from({length:129},(_,i)=>[3+i/32,4+i/4,full,body])));
  const back = probe(code,'transfer(sample)',rows);
  const weight = (x:number) => x<1 ? (4-x*x*(6-3*x))/6 : Math.max(0,2-x)**3/6;
  const faults = ['version,body,full,x_px,flux,hue_error_levels,transmitted_flux_ratio,step_fraction'];
  const ratios = [[],[]] as [number[],number[]];
  const errors = [[],[]] as [number[],number[]];
  let step = 0;
  rows.forEach(([x,flux,full,body],i)=>{
    const v = back[i]!, left = v[3]!;
    const obscured = [5,6,7,8,9].reduce((s,p)=>s+weight(Math.abs(x!-p)),0);
    const transmission = [.2,.4,.8].map(k=>1-obscured*(body ? 1 : 1-Math.exp(-k)));
    const exact = transmission.map((t,c)=>flux!*t/2**c);
    const got = transmission.map((t,c)=>v[c]!+left*t/2**c);
    const centre = Math.max(0, Math.min(1,x!-4));
    const old = [.2,.4,.8].map(k=>Math.exp(-k*centre));
    const extracted = flux!*old[0]!>8 && !full;
    const before = body && x!>=4.5 ? [0,0,0] : extracted ? old.map((t,c)=>flux!*t/2**c) : exact;
    [before,got].forEach((v,index)=>{
      const total = exact.reduce((a,b)=>a+b);
      const ratio = total>0 ? v.reduce((a,b)=>a+b)/total : 1;
      const series = ratios[index]!;
      const jump = i%129 && series[i-1]!>0 ? Math.abs(ratio/series[i-1]!-1) : 0;
      const hue = hueError(v,exact);
      series.push(ratio);
      errors[index]!.push(hue);
      if (hue>3 || jump>.01 || !v.every(x=>Number.isFinite(x) && x>=0))
        faults.push([index?'after':'before',body,full,x,flux,hue,ratio,jump].join(','));
    });
    const error = Math.max(...got.map((n,c)=>Math.abs(n-exact[c]!)));
    expect(error,JSON.stringify({i,x,flux,v,exact,got})).toBeLessThan(1e-5);
    if (Math.max(...exact)>0) expect(hueError(got,exact)).toBeLessThan(.001);
    if (full || (body && obscured>0)) expect(left).toBe(flux);
    if (!body && !full && flux!>20) expect(left).toBe(0);
    if (i%129) step = Math.max(step,Math.abs(left/flux!-back[i-1]![3]!/rows[i-1]![1]!));
  });
  expect(step).toBeLessThan(.06);
  expect(faults.some(x=>x.startsWith('after'))).toBe(false);
  save('glow-gather-faults.csv',faults.join('\n'));
  const labels: [number,string][] = [3,4,5,6,7].map(x=>[32*(x-3),String(x)]);
  plot('glow-gather','The bright-star handoff','A star moves across the limb in steps of 1/32 px. The dust and body probes use the same 4 × 4 footprint.',[
    {title:'Dust edge',note:'Hue error (levels of 255) by stellar centre (px)',range:[0,20],ticks:[0,10,20],labels,
      lines:[['Before',errors[0].slice(0,129)],['After',errors[1].slice(0,129)]]},
    {title:'Opaque limb',note:'Fraction of visible light retained. Only positions with positive visible flux are shown.',range:[0,1.1],ticks:[0,.5,1],
      labels:labels.slice(0,3),lines:[['Before',ratios[0].slice(258,354)],['After',ratios[1].slice(258,354)]]}
  ]);
},30000);

it('funds every wing with the same fraction of the requested source', () => {
  const rows = Array.from({length:113},(_,i)=>[1,10**(i/8-5),1]);
  const result = probe(shaderFunction(wings,'wing_source'),'vec4f(wing_source(vec3f(1,.75,.25),sample.xyz,vec3f(.1,.2,.1)),0)',rows);
  result.forEach((v,i)=>{
    expect(v[0]).toBeGreaterThan(0);
    expect(hueError(v.slice(0,3),[1,.75,.25])).toBeLessThan(.001);
    expect(v[1]!*.2).toBeLessThanOrEqual(rows[i]![1]!);
  });
  expect(shaderFunction(wings,'bright')).toContain('wing_source(');
});

it('has storage for every coarse cell when a bright frame fills both lists', () => {
  const value = (name:string) => Number(new RegExp('const '+name+' = ([0-9]+)u').exec(wings)![1]);
  const side = value('CELL')*value('COARSE');
  for (const [w,h] of [[3840,2160],[4096,2160],[7680,4320],[4097,2305]] as const)
    expect(wingCells(w,h)).toBe(value('FINE_MAX')+Math.ceil(w/side)*Math.ceil(h/side));
  expect(shaderFunction(wings,'spread_wings')).toContain('select(atomicLoad(&list.coarse), fine, few)');
});


it('uses the raster footprint in the bright gather, including clipped subpixel tails', () => {
  const inputs = Array.from({length:65},(_,i)=>[i/64]);
  const weights = probe(shaderFunction(pyramid,'stellar_weights'),'stellar_weights(sample.x)',inputs);
  const reference = probe(shaderFunction(bright,'stellar_weight'),'vec4f(stellar_weight(-1.-sample.x),stellar_weight(-sample.x),stellar_weight(1.-sample.x),stellar_weight(2.-sample.x))',inputs);
  weights.forEach((values,i)=>{
    expect(values.every(v=>v>=0)).toBe(true);
    expect(values.reduce((s,x)=>s+x)).toBeCloseTo(1,6);
    values.forEach((v,c)=>expect(v).toBeCloseTo(reference[i]![c]!,6));
  });
});
