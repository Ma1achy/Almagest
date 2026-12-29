import { plot, save } from './glow-plot';
import { expect, it } from 'vitest';
import trace from '../../src/engine/body/shaders/trace.wgsl?raw';
import { probe, shaderFunction } from './glow-probe';

const source = trace.slice(trace.indexOf('const EDGE_PX'), trace.indexOf('@group(0) @binding(16)'));
const old = shaderFunction(source,'spline') + `
fn face_coverage(o: vec2f, r: f32, inside: f32) -> f32 {
  if (r < .6) { return 3.14159265*r*r*spline(o.x)*spline(o.y); }
  return clamp(0.5 + inside - 1.0 / (24.0 * max(r, 0.5)), 0.0, 1.0);
}`;
const frames = [.1,.3,.55,.5999,.6001,.75,.8,.9,1,1.25,1.5,2,2.5,3,4,5,6,10,30,100,300].flatMap(radius =>
  Array.from({length:17}, (_, i) => ({radius,x:i/16,y:i/32})));

function sweep(code: string) {
  const points: number[][] = [];
  const spans = frames.map(({radius,x,y}) => {
    const start = points.length;
    let full = 0;
    const extent = Math.ceil(radius+2);
    for (let j=-extent; j<=extent; j++) for (let i=-extent; i<=extent; i++) {
      const dx = i-x, dy = j-y, inside = radius-Math.hypot(dx,dy);
      if (radius>=2 && inside>=1) full++;
      else if (inside> -1 || (radius<2 && Math.max(Math.abs(dx),Math.abs(dy))<2)) points.push([dx,dy,radius,inside]);
    }
    return {full,start,end:points.length};
  });
  const values = probe(code,'vec4f(face_coverage(sample.xy,sample.z,sample.w))',points);
  return spans.map(({full,start,end},i) => {
    const sum = values.slice(start,end).reduce((n,v) => n + v[0]!,full);
    return sum/(Math.PI*frames[i]!.radius**2);
  });
}

it('preserves the flux of a moving disc as its edge resolves', () => {
  const before = sweep(old), after = sweep(source);
  const jumps = (a: number[]) => a.map((v,i) => i%17 ? Math.abs(v/a[i-1]!-1) : 0);
  expect(trace.match(/c = face_coverage\(/g)).toHaveLength(2);
  const rows = ['version,radius_px,x_px,y_px,area_ratio,step_fraction'];
  for (const [version,values] of [['before',before],['after',after]] as const) {
    const delta = jumps(values);
    values.forEach((v,i)=>{
      const f = frames[i]!;
      if (!(v>=0 && Number.isFinite(v)) || Math.abs(v-1)>.01 || delta[i]!>.01)
        rows.push([version,f.radius,f.x,f.y,v,delta[i]].join(','));
    });
  }
  save('glow-motion-faults.csv',rows.join('\n'));
  plot('glow-motion','A disc moving across black','Integrated flux relative to πr² at 17 positions. Each step moves 1/16 px horizontally and 1/32 px vertically.',
    [.6001,.9,3].map(radius=>{
      const start = frames.findIndex(f=>f.radius===radius);
      const series = (v:number[])=>v.slice(start,start+17).map(x=>(x-1)*100);
      const limit = Math.ceil(Math.max(...series(before).map(Math.abs),...series(after).map(Math.abs)));
      return {title:radius+' px radius',note:'Area error (%) by horizontal offset (px)',range:[-limit,limit],
        ticks:[-limit,0,limit],labels:[[0,'0'],[4,'0.25'],[8,'0.50'],[12,'0.75'],[16,'1']],
        lines:[['Before',series(before)],['After',series(after)]]};
    }));
  console.log('area error and step', [before,after].map(a => [Math.max(...a.map(v=>Math.abs(v-1))),Math.max(...jumps(a))]));
  expect(Math.max(...jumps(before))).toBeGreaterThan(.01);
  expect(Math.max(...after.map(v=>Math.abs(v-1)))).toBeLessThan(.01);
  expect(Math.max(...jumps(after))).toBeLessThan(.01);
},30000);
