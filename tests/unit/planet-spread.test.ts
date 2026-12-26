import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import trace from '../../src/engine/body/shaders/trace.wgsl?raw';
import telescope from '../../src/engine/camera/shaders/telescope.wgsl?raw';
import pyramid from '../../src/engine/camera/shaders/look.wgsl?raw';
import common from '../../src/engine/camera/shaders/look-common.wgsl?raw';
import { wgslPart } from '../../src/engine/gpu/wgsl-modules';
import { bandKernel } from '../../src/engine/camera/observe/psf';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/camera/camera-optics';
import { LOOKS, lookWeights } from '../../src/engine/camera/graph/looks';
import { lookUniform } from '../../src/engine/gpu/look';
import { blur, level, scatter, tap } from './look-pyramid';
import { AREA, band, disc, ground, H, levels, part, read, W, type Patch } from './planet-meter';

const profile = new WgslParser().parse(`
${wgslPart(trace, 'sizes')}
${part(trace, 'fn spline(', '\n}')}
}
@group(0) @binding(0) var<storage, read> source: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = source[id.x];
  let o = s.xy;
  let r_px = s.z;
  let inside = r_px-length(o);
  var c = 0.;
  if (s.w > 0.) {
    if (any(abs(o)>=vec2f(2.))) { return; }
    let f = -o-floor(-o);
    ${part(telescope, 'let g = 1.0 - f;', '  for (var y=0; y<4;')}
    let pos = vec2u(ceil(o)+1.);
    c = 3.14159265*r_px*r_px*shares[pos.x].x*shares[pos.y].y;
  } else if (r_px < POINT_PX) {
    ${wgslPart(trace, 'tiny_cover')}
  } else {
    ${part(wgslPart(trace, 'face_cover'), 'c = clamp(', '\n')}
  }
  let land = select(.3,1.8,o.x>=0.);
  result[id.x] = c*select(1.05,land,r_px>LAND_PX);
}`);

const glare = new WgslParser().parse(`
${common}
@group(0) @binding(0) var<storage, read> look: LookUniform;
@group(0) @binding(1) var<storage, read> sample: array<f32>;
@group(0) @binding(2) var<storage, read_write> output: array<vec2f>;
${part(pyramid, 'fn given(', 'fn light(')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = given(vec3f(sample[id.x]));
  output[id.x] = vec2f(c.x,look_log(c,0.,look));
}`);

const kernel = bandKernel(PHYSICAL_CAMERA_PRESETS.ideal_space, .55, Math.sqrt(AREA));
const look = LOOKS.gallery, weights = lookWeights(look, H), lu = lookUniform(look, H, 1);
const side = 44, mid = side/2, index = (x: number,y: number) => (y+mid)*side+x+mid;
function optical(d: number, star = false, dx = .5, dy = .5) {
  const xy: number[] = [], input: number[] = [];
  const n = Math.max(2,Math.ceil(d/2)+1);
  for (let y=-n; y<n; y++) for (let x=-n; x<n; x++) {
    xy.push(index(x,y));
    input.push(x+dx,y+dy,d/2,Number(star));
  }
  const c = new Float32Array(xy.length);
  new WgslExec(profile).dispatchWorkgroups('main', xy.length, {0:[new Float32Array(input), c]});
  const light = new Float64Array(side**2);
  xy.forEach((i,k) => {
    kernel.flux.forEach((w,j) => { light[i+(Math.floor(j/3)-1)*side+j%3-1]! += w*c[k]!*ground; });
  });
  return light;
}
function sky(d: number) {
  const a = Math.PI * (d/2)**2, f = Math.max(16,a)/(W*H);
  const body: Patch[] = a < 16 ? [[f,a/16*1.05*ground,true]] : [[f/2,.3*ground,true],[f/2,1.8*ground,true]];
  return read([...body,[(1-f)*.9,.25],[(1-f)*.095,band],[(1-f)*.005,600]], disc(d));
}

function image(d: number, star = false) {
  const state = sky(d), light = optical(d,star);
  const samples = new Float32Array(light.map(x => (x+.25)/state[6]!));
  const out = new Float32Array(2*samples.length);
  new WgslExec(glare).dispatchWorkgroups('main', samples.length, {0:[lu,samples,out]});
  const k = [.125,.375,.375,.125];
  const pyramidOf = (channel: number) => blur(W/2,H/2,weights.length,(i,j) => {
    const x = 2*i-W/2, y = 2*j-H/2;
    if (Math.max(Math.abs(x),Math.abs(y)) >= mid-2) return out[channel]!;
    let sum = 0;
    for (let a=0;a<4;a++) for(let b=0;b<4;b++) sum += k[a]!*k[b]!*out[2*index(x+a-1,y+b-1)+channel]!;
    return sum;
  });
  const halo = scatter(pyramidOf(0),weights.map(w => w[0])), logs = pyramidOf(1);
  let contrast = logs.at(-1)!;
  for (let i=logs.length-2;i>=0;i--) {
    const here = logs[i]!, next = logs[i+1]!, above = contrast;
    contrast = level(here.w,here.h,(x,y) => {
      const u = (x+.5)/here.w, v = (y+.5)/here.h, diff = here.v[y*here.w+x]!-tap(next,u,v);
      return (i===logs.length-2 ? 0 : tap(above,u,v))+weights[i+1]![1]*diff/(1+(diff/look.edge)**2);
    });
  }
  const row = Array.from({length: 49}, (_,i) => [i,0] as const);
  const points = [...row,[-7,0],[-6,0],[0,5],[3,4]] as const;
  const taps = points.map(([x,y]) => {
    const u = .5+(x+.5)/W, v = .5+(y+.5)/H;
    return [tap(halo,u,v), tap(contrast,u,v), tap(logs[0]!,u,v)];
  });
  return levels(state,points.map(([x,y]) => .25+(x < mid ? light[index(x,y)]! : 0)),disc(d),taps);
}
it('uses the star footprint at subpixel size at centre, corner and off-centre', () => {
  expect(kernel.radius).toBe(1);
  for (const [x,y] of [[.5,.5],[0,0],[.125,.875]] as const) {
    const p = optical(.3,false,x,y), s = optical(.3,true,x,y);
    expect(p.reduce((a,b)=>a+b,0)/(Math.PI*.15**2*1.05*ground)).toBeCloseTo(1,5);
    expect(Math.max(...p.map((v,i)=>Math.abs(v-s[i]!)))/ground).toBeLessThan(1e-7);
  }
});
it('retains resolved features, then forms a compact glow and converges to a point star', () => {
  // Unmodified shaders, same probes on a 0–255 sRGB scale.
  const before = { large: [60.506,177.506], small: [47.169,154.17], threeAt16: 35.271, pointAt12: 58.129 };
  const large = levels(sky(1000),[.3*ground,1.8*ground,600],disc(1000));
  expect(large[1]!-large[0]!).toBeGreaterThan(55);
  expect(large[1]).toBeLessThan(240);
  before.large.forEach((v,i) => expect(large[i]!/v).toBeCloseTo(1,3));
  expect(large[2]).toBeLessThan(2);
  expect(levels(sky(30),[600],disc(30))[0]).toBeGreaterThan(225);
  const small = image(30), three = image(3), point = image(.3), star = image(.3,true);
  expect(before.small[1]!-before.small[0]!).toBeGreaterThan(100);
  expect(Math.min(small[49]!,small[7]!)).toBeGreaterThan(248);
  expect(Math.abs(small[49]!-small[7]!)).toBeLessThan(2);
  expect(small[16]).toBeGreaterThan(3*small[19]!);
  expect(small[19]).toBeGreaterThan(4*small[48]!);
  expect(small[48]).toBeLessThan(3);
  expect(three[0]).toBeGreaterThan(248);
  expect(three[16]).toBeLessThan(before.threeAt16/20);
  expect(point[0]).toBeGreaterThan(245);
  expect(point[12]).toBeLessThan(before.pointAt12/30);
  for (const row of [three,point]) {
    const ring = [row[5]!,row[50]!,row[51]!,row[52]!];
    expect(Math.max(...ring)-Math.min(...ring)).toBeLessThan(1);
  }
  expect(Math.max(...point.map((v,i)=>Math.abs(v-star[i]!)))).toBeLessThan(.01);
  const reach = (row: number[]) => row.findIndex(v=>v<30);
  expect(reach(small)).toBeGreaterThan(reach(three));
  expect(reach(three)).toBeGreaterThan(reach(point));
},60000);

it('admits only displayable light to the glare and leaves the telescope flux intact', () => {
  for (const peak of [1,4,8]) {
    const values = new Float32Array(6);
    new WgslExec(glare).dispatchWorkgroups('main',3,{0:[lookUniform(look,H,peak),Float32Array.of(.2,peak,1e7),values]});
    expect(values[0]).toBeCloseTo(.2,6);
    expect(values[2]).toBe(peak);
    expect(values[4]).toBeCloseTo(peak,5);
  }
  const map = lookUniform(look,H,1,undefined,undefined,undefined,.5);
  const out = new Float32Array(2);
  new WgslExec(glare).dispatchWorkgroups('main',1,{0:[map,Float32Array.of(2),out]});
  expect(out[0]).toBe(.5);
  expect(kernel.flux.reduce((a,b)=>a+b,0)).toBeCloseTo(1,10);
});
