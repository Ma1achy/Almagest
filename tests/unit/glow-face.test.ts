import { expect, it } from 'vitest';
import trace from '../../src/engine/body/shaders/trace.wgsl?raw';
import light from '../../src/engine/body/shaders/light.wgsl?raw';
import { probe, shaderFunction, hueError } from './glow-probe';

const code = light.slice(light.indexOf('struct Ball'),light.indexOf('struct Source')) +
  trace.slice(trace.indexOf('const EDGE_PX'),trace.indexOf('@group(0) @binding(16)')) +
  shaderFunction(trace,'leaving') + `
fn lit_face(b: Ball, normal: vec3f) -> vec3f {
  return b.glow*max(0.,normal.z);
}
` + trace.slice(trace.indexOf('const FACE_POINT'),trace.indexOf('@compute @workgroup_size(8, 8)')) + `
fn pixel_light(o: vec2f, r: f32, star: f32) -> vec4f {
  let inside = r-length(o);
  let coverage = face_coverage(o,r,inside);
  if (coverage<=0.) { return vec4f(0); }
  var b = Ball();
  b.sin_a = sin(r*1e-5);
  b.cos_a = cos(r*1e-5);
  b.star = star;
  b.albedo = vec3f(.35,.55,.85);
  b.glow = vec3f(1.,.85,.7);
  b.dir = vec3f(0,0,-1);
  let side = vec3f(o/max(length(o),1e-30),0);
  let mu = sqrt(max(0.,1.-dot(o,o)/(r*r)));
  let normal = vec3f(o/r,mu);
  let asked = select(select(FACE_POINT,FACE_EDGE,inside<EDGE_PX),FACE_WHOLE,r<POINT_PX);
  let face = face_light(b,asked,normal,mu,side,b.dir,inside,1e-5);
  let seen = select(face.mean,face.point,asked==FACE_POINT);
  return vec4f(coverage*seen,coverage);
}`;

it.each([0,1])('integrates a full-phase Lambert planet or a limb-darkened sun, star = %i',star=>{
  // source: mean direction cosine over a projected hemisphere is 2/3.
  const mean = [1,.85,.7].map((v,c)=>v*(star ? 1-[.35,.55,.85][c]!/3 : 2/3));
  const points: number[][] = [];
  const frames = [.1,.5999,.6001,.75,1,1.25,1.75,2,2.4,2.5,3,4,5,6].flatMap(r=>
    Array.from({length:9},(_,i)=>{
      const start = points.length;
      for (let x=-7;x<=7;x++) for (let y=-7;y<=7;y++)
        if (Math.hypot(x-i/8,y-i/16)<r+2) points.push([x-i/8,y-i/16,r,star]);
      return {r,start,end:points.length};
    }));
  const values = probe(code,'pixel_light(sample.xy,sample.z,sample.w)',points);
  expect(values.every(row=>row.every(v=>v>=0 && Number.isFinite(v)))).toBe(true);
  if (star) expect(values.every(v=>v[3]===0 || v.slice(0,3).every(x=>x>0))).toBe(true);
  const levels = frames.map(({r,start,end})=>mean.map((_,c)=>
    values.slice(start,end).reduce((s,v)=>s+v[c]!,0)/(Math.PI*r*r)));
  const hues = levels.map(v=>hueError(v,mean));
  const steps = levels.map((v,i)=>i%9 ? Math.max(...v.map((x,c)=>Math.abs(x/levels[i-1]![c]!-1))) : 0);
  console.log('max hue, step and bias',Math.max(...hues),Math.max(...steps),Math.max(...levels.flatMap(v=>v.map((x,c)=>Math.abs(x/mean[c]!-1)))));
  expect(Math.max(...hues)).toBeLessThan(3);
  expect(Math.max(...steps)).toBeLessThan(.01);
},60000);
