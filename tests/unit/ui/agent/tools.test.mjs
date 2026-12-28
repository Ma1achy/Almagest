import { existsSync, unlinkSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from '../../../../src/ui/verbs.mjs';
import { readPng } from '../../../../tools/studies/drawn/files';
import { filmPath, softwareCommands } from '../../../../tools/cli/batch.mjs';
import { changes, compare, mapPicture, strip } from '../../../../tools/cli/inspect/compare.mjs';
import { permitted } from '../../../../tools/cli/session/guard.mjs';
import { byMaker, functionsOf, heapCollections, intervals, profileTimes } from '../../../../tools/cli/profile/index.mjs';
import { watchPipelines } from '../../../../tools/cli/inspect/record.mjs';
import { describe, dispatchInput, runShader } from '../../../../tools/cli/inspect/shader.mjs';

const shader = `
struct Row { point: vec3f, id: u32 }
var<private> scratch: Row;
@group(0) @binding(0) var<storage, read_write> items: array<f32>;
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  items[id.x] = items[id.x] * 2.0;
}`;
it('runs a small compute dispatch using the same text that reports the bindings', () => {
  expect(describe(shader)).toMatchObject({privateBytes:16,bindings:[{name:'items',group:0,binding:0}]});
  const bindings = {0:{0:{type:'f32',data:[1,2,3]}}};
  expect(runShader(shader,{groups:[3,1,1],bindings})).toMatchObject({bindings:{0:{0:[2,4,6]}},nonFinite:0});
  expect(()=>runShader(shader,{groups:[0],bindings})).toThrow('groups');
});
it('accounts for individual profiler samples in milliseconds by caller', () => {
  const nodes = ['root','work'].map((functionName,i)=>({id:i,children:i?[]:[1],callFrame:{functionName,lineNumber:0}}));
  expect(functionsOf({nodes,samples:[0,1,1],timeDeltas:[500,1000,1500]})[0]).toMatchObject({name:'work',caller:'root',selfMs:2.5});
  expect(changes({frame:{pages:3}},{frame:{pages:1}})).toEqual([{path:'frame.pages',before:3,after:1,delta:-2}]);
});
it('joins frames and writes a difference map from the engine picture comparison',async()=>{
  const names = ['left','right','diff','both'].map(k=>'.test-'+process.pid+'-'+k+'.png');
  const [a,b,out,both] = names;
  try {
    for (const file of [a,b]) await mapPicture({width:4,height:2,rgba:Array(8).fill(file===a ? 0xff000000 : 0xffffffff)},file);
    expect(await compare([a,b],{out})).toMatchObject({worst:255,over2:1});
    expect(readPng(out)).toMatchObject({w:4,h:2});
    await strip([a,b],both);
    const result = readPng(both);
    expect(result.w).toBe(8);
    expect(result.data[0]).toBe(0);
    expect(result.data[12]).toBe(255);
  } finally { for (const file of names) if (existsSync(file)) unlinkSync(file); }
});
it('checks active bindings and shares the same dispatch input with the software device',()=>{
  expect(()=>dispatchInput(shader,{})).toThrow('Missing binding 0.0');
  expect(()=>dispatchInput(shader,{bindings:{0:{2:{type:'u32',data:[1]}}}})).toThrow('active buffer');
  const input = {bindings:{0:{0:{type:'f32',data:[1]}}}};
  expect(dispatchInput(shader,input).rows).toEqual([{type:'f32',data:[1],group:0,binding:0,uniform:false}]);
});
it('compares profiles by caller, reports measured collection and gaps, and leaves missing timings unknown',()=>{
  const path = 'http://127.0.0.1:5173/src/a.ts';
  const nodes = ['root','draw','draw'].map((functionName,i)=>({id:i,children:i?[]:[1,2],callFrame:{functionName,url:path,lineNumber:0}}));
  expect(profileTimes({nodes,samples:[1,2],timeDeltas:[1100,1900]})).toEqual({selfMs:{'/src/a.ts 1 draw root':3}});
  expect(heapCollections([])).toBeNull();
  expect(heapCollections([{name:'MinorGC',args:{usedHeapSizeBefore:500,usedHeapSizeAfter:100}}])).toBe(400);
  const pass = (a,b) => ({name:'stars',ok:true,begin:BigInt(a)*1000000n,end:BigInt(b)*1000000n});
  expect(intervals([pass(1,6),pass(2,3),pass(7,9),{name:'unknown'}])).toEqual([
    {name:'stars',durationMs:5,gapBeforeMs:null},{name:'stars',durationMs:1,gapBeforeMs:0},
    {name:'stars',durationMs:2,gapBeforeMs:1},{name:'unknown'},
  ]);
  expect(byMaker([{maker:'rock',elapsedMs:3},{maker:'rock',elapsedMs:7,workerMs:5}]))
    .toEqual({rock:{jobs:2,timed:1,elapsedMs:10,workerMs:5}});
});
it('keeps quoted destinations together and does not run shells or start sessions in a path or a workflow',()=>{
  expect(filmPath([['go "double star"','time step 1'],'turn 2'])[0][0].args).toEqual(['double star']);
  expect(()=>filmPath(['film path.json'])).toThrow('camera');
  expect(()=>softwareCommands([['open']])).toThrow('one-shot');
  expect(()=>softwareCommands([['--on=chip','look']])).toThrow('software');
  const commands = softwareCommands([['look','--out','a.png'],['look','--out=b.png'],['compare','a.png','b.png'],['profile','cpu']]);
  expect(commands[2]).toEqual(['compare','pictures/0-a.png','pictures/1-b.png','--on','soft','--out','pictures/2-compare.png']);
  expect(commands[3]).toContain('pictures/3-profile.cpuprofile');
});
it('requires a lane, lock and both stop checks before any real-device work',()=>{
  const env = {GPU_LANE:'test',GALAXY_GPU_LOCK:'unused-lock',GPU_STOP_FILE:'unused-stop-'+process.pid};
  expect(permitted(env)).toBe(env.GALAXY_GPU_LOCK);
  for (const key of Object.keys(env)) expect(()=>permitted({...env,[key]:undefined})).toThrow('Chip stopped');
  for (const key of ['GPU_JOB_STOP','GPU_STOP_FILE']) expect(()=>permitted({...env,[key]:'package.json'})).toThrow('Chip stopped');
});
it('shows each outstanding pipeline and removes it on either success or refusal',async()=>{
  const record = {}, device = {createComputePipelineAsync:async d=>d.label,createRenderPipelineAsync:async()=>{throw Error('refused');}};
  watchPipelines(device,record);
  const one = device.createComputePipelineAsync({label:'march'});
  const two = device.createRenderPipelineAsync({vertex:{entryPoint:'stars'}});
  expect([...record.pending.values()].map(p=>p.label)).toEqual(['march','stars']);
  await expect(two).rejects.toThrow('refused');
  expect(await one).toBe('march');
  expect(record.pending.size).toBe(0);
});
it('keeps zero as an immediate check and disallows disabling the browser timeout by accident',()=>{
  expect(parse(['check','ground.settled','--within','0']).flags.within).toBe('0');
  expect(()=>parse(['look','--within','0'])).toThrow('positive');
});
