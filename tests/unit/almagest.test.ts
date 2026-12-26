import { expect, it } from 'vitest';
import { COMMANDS, environmentOf, execute, runCommand } from '../../src/ui/commands';
import { parse, verbs } from '../../src/ui/verbs.mjs';
import { testCondition } from '../../src/ui/inspect';
import { residentLevel } from '../../src/ui/view-picture';
import { PageTable } from '../../src/kinds/planet/land/table';
import { lightPixels } from '../../src/engine/view-pixels';
import { Tap } from '../../src/app/measure/tap';
import { rig } from './interface/rig';
import { madeUpDevice } from './measure/made-up-device';

function stand() {
  const {engine,m} = rig();
  m.attach(engine);
  const env = environmentOf(m);
  return {engine,env,run:(...args:string[]) => execute(parse(args),env)};
}
it('shares words, typed arguments, device lists and examples between shell and console', () => {
  expect(COMMANDS.map(c=>c.name)).toEqual(verbs.map(v=>v.name));
  expect(new Set(verbs.map(v=>v.name)).size).toBe(verbs.length);
  for (const v of verbs) {
    expect(v.example.startsWith(v.name)).toBe(true);
    expect(v.on.length || ['proof','hunt'].includes(v.name)).toBeTruthy();
    if (v.words) expect(v.arguments.length).toBeGreaterThan(0);
  }
  expect(parse(['look','two-suns','--soft','--size','123x456']).flags.on).toBe('soft');
  expect(()=>parse(['buffer','read','a','--rows','3:2'])).toThrow('START:END');
  expect(()=>parse(['profile','cpu','--seconds','Infinity'])).toThrow('seconds');
});
it('uses the same visit for console and shell queries', () => {
  const {env,run,engine} = stand();
  expect(run('go','two-suns')).toMatchObject({mode:'orbit'});
  expect(run('where')).toMatchObject({frame:expect.any(String)});
  expect(JSON.parse(runCommand('/read counts.bodies',env))).toBe(4);
  expect(run('state')).toMatchObject({where:{address:expect.stringContaining('#state=')}});
  expect(run('frame')).toMatchObject({counts:{bodies:4},telemetry:null});
  expect(run('near','moon')).toHaveLength(1);
  expect(run('near','--distance','0')).toHaveLength(0);
  expect(run('turn','2')).toMatchObject({width:1440});
  expect(run('lens','1.1')).toBe(engine.session.camera);
  expect(run('pixel','720','450','--why')).toHaveProperty('ray');
  expect(run('lod','ground')).toMatchObject({available:false});
  expect(run('views')).toContainEqual(expect.objectContaining({name:'patches',available:true}));
  expect(run('view','steps')).toContain('March steps');
  expect(engine.session.obs.shaderDebugMode).toBe(7);
  expect(run('view','kernels')).toContain('Tile kernels');
  expect(engine.session.obs.shaderDebugMode).toBe(8);
  expect(run('view','overdraw')).toContain('Overdraw');
  expect(engine.session.obs.shaderDebugMode).toBe(5);
  expect(run('view','stars')).toContain('Star cells');
  expect(engine.session.debug.octreeChannel).toBe('stars');
  expect(run('set','causes.imagined','0.4')).toBe(.4);
  expect(run('time','set','-1')).toContain('-1');
  expect(run('time','step','2')).toContain('1');
  expect(run('check','clock.seconds=1')).toMatchObject({pass:true});
  expect(testCondition({x:2},'x>=3').pass).toBe(false);
  expect(()=>run('set','camera.__proto__','4')).toThrow('Unknown setting');
  expect(()=>run('pixel','-1','0')).toThrow('inside');
  expect(run('orbit')).toMatchObject({mode:'orbit'});
  expect(run('walk')).toHaveProperty('mode');
});
it('queries the actual seed chain, orbital record and light requests', () => {
  const {run} = stand();
  const a = run('gen','explain','system:42');
  expect(a).toMatchObject({system:{input:{seed:42}}});
  expect(run('gen','explain')).toEqual(a);
  expect(run('gen','diff','42','24')).toHaveLength(2);
  expect(run('physics','orbits','--at','1000')).toMatchObject({at:{seconds:1000}});
  expect(run('physics','frames')).toHaveProperty('stage');
  expect(run('physics','ground')).toHaveProperty('heightM');
  expect(run('physics','light')).toHaveProperty('sources');
  run('go','hole-before-galaxy');
  expect(run('physics','ray')).toHaveProperty('legs');
});
it('reports resident level, counts invalid and negative light, keeps invalid colours distinct', () => {
  const table = new PageTable(10), dir: [number,number,number] = [1,0,0];
  expect(residentLevel(table,0,dir)).toBe(-1);
  table.take({ball:0,face:0,level:0,i:0,j:0},1);
  expect(residentLevel(table,0,dir)).toBe(0);
  const p = lightPixels(Float32Array.of(NaN,-1,2,0,0,0,0,0,0),true);
  expect(p.numbers).toMatchObject({nonFinite:1,negative:1,maxStops:1});
  expect([...p.data]).toEqual([255,0,255,255,255,255,0,255,0,0,0,255]);
});
it('captures a resource on the same encoder either side of a pass', () => {
  const {device} = madeUpDevice({}), order: string[] = [];
  const tap = new Tap(device,{boundary:(encoder,when,label)=>{expect(encoder).toBe(enc);order.push(when+' '+label);}});
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass({label:'light'});
  order.push('draw'); pass.end(); tap.remove();
  expect(order).toEqual(['before light','draw','after light']);
});

import { marchPixels } from '../../src/engine/view-pixels';
import { materialOf, surfaceNormal } from '../../src/ui/surface-reading';
import { targetAt } from '../../src/ui/target-at';

it('shows the march counts and classifications separately from raster overdraw', () => {
  const counts = marchPixels(Float32Array.of(0,4,8),false);
  expect(counts.numbers).toEqual({rays:3,steps:12,maxSteps:8});
  expect(counts.data[0]).toBe(0);
  expect(counts.data[8]).toBe(255);
  const kernels = marchPixels(Float32Array.of(0,1,1,2,3,4,5),true);
  expect(kernels.numbers.raysByKernel).toEqual({skipped:1,light:2,dense1:1,denseN:1,prim:1,whole:1});
  expect(()=>marchPixels(Float32Array.of(6),true)).toThrow('kernel');
  expect(surfaceNormal(i=>[i%2,i>>1,-2],0,2)).toEqual([0,0,1]);
  expect(materialOf({water:0,of:[['dust',.1],['sandstone',.9]]})).toBe('sandstone');
  expect(materialOf({water:1})).toBe('water');
});
it('hides a label behind the same solid sphere the engine sees',()=>{
  const {engine,run} = stand();
  run('go','two-suns');
  const world = engine.sphere('world')!, screen = engine.project(world.position)!;
  expect(targetAt(engine,world,screen)).not.toBeNull();
  const [x,y,z] = engine.axes()[2];
  const [a,b,c] = world.position;
  const behind = {id:'behind',position:[a-x*world.radiusM*2,b-y*world.radiusM*2,c-z*world.radiusM*2] as [number,number,number]};
  expect(targetAt(engine,behind,screen)).toBeNull();
  expect(run('view','stars')).toContain('Star cells');
  expect(run('view')).toContain('Star cells');
  expect(()=>run('set','showOctree','__proto__')).toThrow('true or false');
});

import { cellChanges } from '../../src/ui/inspect-frame';
import { Feet } from '../../src/engine/solid/feet';
import { visitor } from '../../src/engine/solid/visitor';

it('identifies resident cells by location when the availability of a brick changes',()=>{
  const a = {level:2,lo:[0,0,0] as [number,number,number],edge:1,owner:0,missing:true};
  const b = {...a,level:3};
  expect(cellChanges([a,b],[{...a,missing:false}])).toEqual({added:[],dropped:[b]});
});
it('predicts frames without moving the visit and reads a pixel light direction',()=>{
  const {run} = stand();
  run('go','system:42');
  const before = run('physics','frames');
  expect(run('physics','frames','--at','31')).toMatchObject({at:{seconds:31,frames:expect.any(Array)}});
  expect(run('physics','frames')).toEqual(before);
  run('go','two-suns');
  expect(run('physics','light','720','450')).toMatchObject({body:'world',sources:expect.any(Array)});
  expect(()=>parse(['physics','light','1'])).toThrow('physics');
  expect(()=>parse(['physics','sweep','1','a','1'])).toThrow('metres');
});
it('sweeps the actual standing body in turning ground coordinates and keeps the contact for the overlay',()=>{
  const {run,engine} = stand();
  expect(()=>run('physics','shapes')).toThrow('Walk');
  const feet = new Feet('test',{radiusM:1000,gravity:9.8,height:()=>0,version:()=>1},1.65);
  engine.walking = true;
  feet['who'] = visitor([0,0,1002],[0,1,0]);
  engine['feet'] = feet;
  expect(run('physics','sweep','0','0','-3')).toMatchObject({sweep:{touch:{what:'ground'}}});
  expect(run('physics','shapes')).toMatchObject({sweep:{wayM:[0,0,-3]}});
});
