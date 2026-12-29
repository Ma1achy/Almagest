import { probe, shaderFunction } from './glow-probe';
import split from '../../src/engine/camera/shaders/telescope-split.wgsl?raw';
import { buildPyramidTransfer } from '../../src/engine/gpu/telescope-pyramid';
import { buildTransferPlan } from '../../src/engine/gpu/telescope-plan';
import { expect, it } from 'vitest';
import { mixed } from '../../src/engine/gpu/telescope-fade';
import { cellKernel, splitSharpKernel } from '../../src/engine/gpu/telescope-split';
import { PHYSICAL_CAMERA_PRESETS, SURVEY_PRESETS } from '../../src/engine/config';
import { telescopeKernels, draftKernels } from '../../src/engine/camera/observe/psf';

const grid = {camera:PHYSICAL_CAMERA_PRESETS.ideal_space,survey:SURVEY_PRESETS.alexa65_rgb,pixelScaleArcsec:.0442};
const impulse = (radius:number) => {
  const flux = new Float64Array((2*radius+1)**2);
  flux[(flux.length-1)/2]=1;
  return {radius,flux};
};

it('centres every band through the fade when the widest band changes', () => {
  for (const s of [0,.25,.5,.75,1]) {
    const ks = mixed(()=>[1,4,2].map(impulse),()=>[2,1,5].map(impulse),s)(grid,100);
    for (const k of ks) expect(k).toEqual(impulse(5));
  }
});

it('sends a padded point entirely through the native core', () => {
  const {core,coarse} = splitSharpKernel(impulse(6));
  expect(core).toEqual([1,0,0,0,0,0]);
  expect(coarse.flux.every(v => v === 0)).toBe(true);
});

it('keeps the combined impulse nonnegative for all four positions on the cell grid', () => {
  const cells = (p: number) => {
    const c = Math.floor(p/2);
    return [[c,.75],[c+(p===2*c ? -1 : 1),.25]] as const;
  };
  for (const k of [...draftKernels(grid,100),...telescopeKernels(grid,100)]) {
    const {core,coarse} = splitSharpKernel(k), r = coarse.radius;
    for (const x of [0,1]) for (const y of [0,1]) {
      let sum = 0, min = 0;
      for (let i=-2*r-3; i<=2*r+3; i++) for (let j=-2*r-3; j<=2*r+3; j++) {
        const a = Math.min(Math.abs(i),Math.abs(j)), b = Math.max(Math.abs(i),Math.abs(j));
        let value = core[b*(b+1)/2+a] ?? 0;
        for (const [cx,wx] of cells(x)) for (const [cy,wy] of cells(y))
          for (const [u,t] of cells(x+i)) for (const [v,h] of cells(y+j))
            if (Math.max(Math.abs(u-cx),Math.abs(v-cy))<=r)
              value += wx*wy*t*h*coarse.flux[(v-cy+r)*(2*r+1)+u-cx+r]!/4;
        sum += value;
        min = Math.min(min,value);
      }
      expect(min).toBeGreaterThanOrEqual(-Number.EPSILON);
      expect(sum).toBeCloseTo(1,8);
    }
  }
});

it('addresses unequal bands with one stride in the exact gather and every pyramid level', () => {
  const bands = [1,3,18].map(impulse);
  const plan = buildPyramidTransfer(bands);
  expect(plan.fullRadius).toBe(18);
  expect(plan.interiorMassAA).toEqual([1,1,1]);
  const centre = 3*18*38;
  expect([...plan.exactKernel.slice(centre,centre+3)]).toEqual([1,1,1]);
  expect(plan.otfs64.every(level=>level.every(Number.isFinite))).toBe(true);
});

it('makes a finite edge table even when only one band needs a wing', () => {
  const bands = [1,2,5].map(impulse);
  const outer = bands[2]!.flux;
  outer[60] = .999;
  for (const i of [5,55,65,115]) outer[i] = .00025;
  const plan = buildTransferPlan(grid,80,64,{},undefined,true,()=>bands);
  expect(plan.split?.levels).toBe(1);
  expect(plan.entries[0]!.sums.every(Number.isFinite)).toBe(true);
  expect(plan.entries[0]!.groups.every(g=>g.packed.every(Number.isFinite))).toBe(true);
});

it('does not leave negative sidelobes when removing the pixel footprint', () => {
  const k = cellKernel(impulse(10),1);
  expect(k.flux.every(v=>v>=0)).toBe(true);
  expect(k.flux.reduce((a,b)=>a+b)).toBeCloseTo(1,12);
});

it('keeps the core during an extreme change of scale with far wings', () => {
  const g = {...grid,camera:PHYSICAL_CAMERA_PRESETS.human_eye,pixelScaleArcsec:.01};
  const ks = mixed(()=>[1,1,1].map(impulse),()=>[5,5,5].map(impulse),.25)(g,100);
  for (const k of ks) {
    expect(k.flux.every(v=>v>=0 && Number.isFinite(v))).toBe(true);
    expect(k.flux.reduce((a,b)=>a+b)).toBeCloseTo(1,10);
  }
});

it('conserves the split response at the border and on the last half cell', () => {
  const extent = 17;
  const rows = Array.from({length:extent},(_,i)=>Array.from({length:7},(_,j)=>[i+j-3,extent])).flat();
  const reflected = probe(shaderFunction(split,'reflect_pixel'),'vec4f(vec2f(reflect_pixel(vec2i(sample.x),vec2i(sample.y))),0,0)',rows);
  const response = Array<number>(extent).fill(0);
  reflected.forEach(([x],i)=>response[x!]! += [1,6,15,20,15,6,1][i%7]!/64);
  expect(response).toEqual(Array(extent).fill(1));
  for (const width of [16,17]) for (const height of [12,13]) {
    const data = Array.from({length:width*height},(_,i)=>[Math.floor(i%width/2),Math.floor(i/width/2),width,height]);
    const shares = probe(shaderFunction(split,'cell_density'),'vec4f(cell_density(vec2u(sample.xy),vec2u(sample.zw)))',data);
    const total = shares.reduce((s,v)=>s+v[0]!,0);
    expect(total).toBeCloseTo(Math.ceil(width/2)*Math.ceil(height/2),8);
  }
});
