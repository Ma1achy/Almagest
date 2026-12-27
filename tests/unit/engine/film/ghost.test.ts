import {expect, it} from 'vitest';
import {filmParameters} from '../../../../src/engine/film/parameters';

// Ren Ng, CS184/284A, Camera Lenses, slide 118, double Gauss (mm).
// https://cs184.eecs.berkeley.edu/sp25/assets/lectures/15-16-camera-lenses.pdf#page=118
const radius = [58.95,169.66,38.55,81.54,25.5,Infinity,-28.99,81.54,-40.77,874.13,-79.46];
const index = [1.67,1,1.67,1.699,1,1,1.603,1.658,1,1.717,1];
const gap = [7.52,.24,8.05,6.55,11.41,9,2.36,12.13,.38,6.44,72.228];

// Fixed global z axis, slope dy/dz. Reverse the travel sign at each
// mirror. Stop at surface 5 on the first pass defines the chief ray.
function trace(y: number, slope: number, ghost=false) {
  let direction=1, n=1, stop=0;
  for (let i=0;i<radius.length;i+=direction) {
    if (i===5 && direction===1) stop=y;
    if (ghost && (i===8 || (direction===-1 && i===4))) {
      slope = -slope-2*y/radius[i]!;
      direction *= -1;
      if (i===4) ghost=false;
    } else {
      const next = index[direction===1 ? i : i-1]!;
      slope = (n*slope-(next-n)*y/radius[i]!)/next;
      n=next;
    }
    y += slope*direction*gap[direction===1 ? i : i-1]!;
  }
  return {y,slope,stop};
}

it('matches the inverted pupil to the paraxial double reflection at Gaussian focus',()=>{
  const cfg=filmParameters({id:'cinestill',cdPerUnit:1,skyCd:0,seconds:600,
    fNumber:1.8,automatic:false,tracking:true,crop:1,frame:0},1920,1280);
  const marginal=trace(1,0);
  const focal=-1/marginal.slope;
  const focus=-marginal.y/marginal.slope;
  const intercept=(ray:ReturnType<typeof trace>)=>ray.y+focus*ray.slope;
  const chief=-trace(0,1).stop/marginal.stop;
  expect(intercept(trace(chief,1))).toBeCloseTo(focal,6);
  expect(cfg[468*4]).toBeCloseTo(intercept(trace(chief,1,true))/focal,4);
  expect(cfg[468*4+1]).toBeCloseTo(intercept(trace(1,0,true))*50000/3.6,0);
  expect(cfg[469*4+1]).toBeLessThan(cfg[469*4+2]!);
});
