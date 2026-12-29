import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { parse, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';
import { sampleGrid } from '../../../../src/ui/field/grid/sample.dev';
import { surveySystems } from '../../../../src/ui/survey/systems.dev';
import { bodyFaults } from '../../../../src/ui/inspect/body-faults.dev';
import { findingsOf } from '../../../../tools/cli/answer.mjs';

const cli=(...args)=>JSON.parse(execFileSync(process.execPath,['tools/cli/almagest.mjs',...args],{encoding:'utf8'}));
it('discovers every command and reads its schema without a device',()=>{
  const help=cli('help','--json');
  expect(help.data.verbs.map(v=>v.name)).toEqual(verbs.map(v=>v.name));
  for (const verb of verbs) {
    expect(parse([verb.name,'--schema']).flags.schema).toBe(true);
    if (verb.bare) expect(parse(wordsOf(verb.example).map(s=>s==='NAME'?'a'.repeat(24):s)).name).toBe(verb.name);
  }
  const form=cli('dump','--schema').data;
  expect(form.properties.data.properties.measures.additionalProperties.properties.leastPoint.items.type).toBe('number');
  expect(form.properties.data.properties.artifact.required).toContain('shape');
  expect(form.required).toEqual(['ok','what','at','units','summary','data','findings','pictures','next']);
  for (const args of [['--grid','0'],['--region','box:,,0,2'],['--as','raw'],['--level','-1']])
    expect(()=>parse(['dump','web',...args])).toThrow();
});
it('uses the real twin, includes the build and reports body values in SI units',()=>{
  const body=cli('dump','bodies','--scene','star','--fields','id,radius');
  expect(body.data.rows[0].radius).toBeGreaterThan(0);
  expect(Object.keys(body.data.rows[0]).sort()).toEqual(['id','radius']);
  expect(body.at.build).toContain('local');
  expect(body.units.radius).toBe('m');
  expect(body.at.address).toMatch(/^\d+(\/\d+)+$/);
});
it('names faults in a grid and locates the extremes',()=>{
  const grid=sampleGrid({units:{density:'ratio'},coordinateUnit:'Mpc',radius:1,ceiling:{density:1},
    read:([x])=>({density:x===0 ? NaN : Math.abs(x)})},{grid:'3',region:'box'});
  expect(grid.measures.density).toMatchObject({nonFinite:9,empty:0,leastPoint:[-1,1,-1],most:1});
  expect(grid.measures.density.clipped).toBe(18);
  expect(grid.findings[0].text).toContain('non-finite');
  const bad=sampleGrid({units:{wind:'m/s'},coordinateUnit:'unit direction',radius:1,
    read:([,y])=>({wind:y<0?-1:1})},{grid:'5',region:'sphere'});
  expect(bad.findings.some(f=>f.text.includes('seam'))).toBe(true);
});
it('uses the formation law, rejects a repeated seed and trips a chosen gate',()=>{
  const s=surveySystems(parse(['survey','system','--n','4','--seeds','4:7','--fail-if','n>=4']));
  expect(s.summary.expected).toBe(.46);
  expect(s.failed).toBe(true);
  expect(s.rows.map(r=>r.address)).toEqual(['system:4','system:5','system:6','system:7']);
  expect(()=>surveySystems(parse(['survey','system','--n','4','--seeds','4:6']))).toThrow('different');
});
it('orders findings and identifies impossible masses, orbits and late ground',()=>{
  const findings=bodyFaults([{id:'test',radius:1,mass:-2,orbit:{a:1,e:1.3},warmth:400}]);
  const list=findingsOf({findings,frame:{ground:{late:14,coarser:3}}});
  expect(list.map(f=>f.value)).toEqual([-2,1.3,14]);
  expect(list[2].text).toContain('3 levels');
});
it('names a discontinuity at a shared tile node separately from parent detail',async()=>{
  const {edgeDifference}=await import('../../../../src/ui/place/ground-edge.dev');
  const child=[0,1,2,3,4];
  const neighbour=edgeDifference(child,[0,1,2,-3,4]);
  const parent=edgeDifference(child,[0,2,5],2);
  expect(neighbour).toMatchObject({mismatches:1,worstM:6,at:3});
  expect(parent).toMatchObject({mismatches:1,worstM:1,at:4});
  const data=sampleGrid({units:{height:'m'},coordinateUnit:'unit direction',radius:1,
    edge:{level:1,parent,neighbour},read:([,y])=>({height:y})},{region:'line',grid:'3'});
  expect(data.findings.map(f=>f.text)).toEqual(['Ground heights disagree at 1 shared nodes on +x and +y. Largest gap is 6 m.']);
});
it('finds a repeating four-sample ripple with the measured variance and counts skipped rows',async()=>{
  const {rowSpectrum}=await import('../../../../src/ui/drawing/rows/spectrum.dev');
  const wave=[0,1,0,-1,0,1,0,-1];
  const spectrum=rowSpectrum([...wave,...wave.map(()=>NaN)],8,false);
  expect(spectrum.omitted).toBe(1);
  expect(spectrum.bands.map(b=>[b.longestSamples,b.power])).toEqual([[8,0],[4,.5],[2,0]]);
  expect(rowSpectrum([...wave,0],9,true).bands).toEqual(spectrum.bands);
  const padded=rowSpectrum([2,3,4],3,false);
  expect(padded.bands.reduce((sum,b)=>sum+b.power,0)).toBeCloseTo(2/3);
});
