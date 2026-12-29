import { existsSync, unlinkSync } from 'node:fs';
import { expect, it } from 'vitest';
import { describe, runShader } from '../../tools/look/shader.mjs';
import { decodeRows, layoutOf, textureValues } from '../../tools/look/resources.mjs';
import { changes, compare, mapPicture, strip } from '../../tools/look/compare.mjs';
import { functionsOf } from '../../tools/look/profile.mjs';
import { readPng } from '../../tools/drawn/files';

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
it('reads WGSL struct offsets and table rows, including non-finite half and full floats', () => {
  const row = Float32Array.of(1,-2,Infinity,0);
  new Uint32Array(row.buffer)[3] = 5;
  expect(decodeRows(row.buffer,layoutOf('Row',[shader]))).toEqual({nonFinite:1,rows:[{point:[1,-2,'Infinity'],id:5}]});
  const table = {rows:1,shape:{light:['x','y','z','id:u32']},at:{light:0}};
  expect(decodeRows(row.buffer,layoutOf('test',[],table)).rows[0].light).toEqual({x:1,y:-2,z:'Infinity',id:5});
  const half = textureValues(Uint16Array.of(0x3c00,0x8001,0xfc00,0x7e00).buffer,'rgba16float');
  expect(half.nonFinite).toBe(2);
  expect([...half.values]).toEqual([1,-(2**-24),-Infinity,NaN]);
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

import { dispatchInput } from '../../tools/look/shader.mjs';
import { recordTables } from '../../tools/look/record.mjs';
import { readFileSync } from 'node:fs';
it('checks active bindings and shares the same dispatch input with the software device',()=>{
  expect(()=>dispatchInput(shader,{})).toThrow('Missing binding 0.0');
  expect(()=>dispatchInput(shader,{bindings:{0:{2:{type:'u32',data:[1]}}}})).toThrow('active buffer');
  const input = {bindings:{0:{0:{type:'f32',data:[1]}}}};
  expect(dispatchInput(shader,input).rows).toEqual([{type:'f32',data:[1],group:0,binding:0,uniform:false}]);
});
it('decodes padded matrices, arrays, atomics and halves and picks up tables from the constructor',()=>{
  const name = 'Measurements';
  const layout = layoutOf(name,['struct Measurements { m:mat3x3f, a:array<vec3f,2>, b:atomic<u32>, c:vec2h }']);
  const data = Float32Array.from({length:layout.size/4},(_,i)=>i);
  new Uint32Array(data.buffer)[20] = 99;
  new Uint16Array(data.buffer).set([0x3c00,0x7c00],42);
  expect(decodeRows(data.buffer,layout)).toEqual({nonFinite:1,rows:[{
    m:[[0,1,2],[4,5,6],[8,9,10]],a:[[12,13,14],[16,17,18]],b:99,c:[1,'Infinity'],
  }]});
  expect(recordTables(readFileSync('src/engine/table.ts','utf8'))).toContain('tables.set(prefix,this)');
  expect(()=>recordTables('')).toThrow('constructor');
});

import { byMaker, heapCollections, intervals, profileTimes } from '../../tools/look/profile.mjs';
import { filmPath, softwareCommands } from '../../tools/look/batch.mjs';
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

import { preview, readyForPicture } from '../../tools/look/preview.mjs';
it('waits for a march or a prepared body, then sizes preview gas maps to the ray plane',()=>{
  const telemetry = {held:false,preparing:false,stands:false};
  let input;
  const dustVolume = {setScene:s=>input=s};
  const session = {renderer:{resources:{dustVolume},bodies:null},obs:{},setObs(){},applyQualityTier(tier){this.qualityTier=tier;}};
  const engine = {session};
  expect(readyForPicture(engine,telemetry)).toBe(false);
  expect(readyForPicture(engine,{...telemetry,stands:true})).toBe(true);
  const stars = {...telemetry,activeSplatCount:1};
  expect(readyForPicture(engine,stars)).toBe(true);
  session.obs.shaderDebugMode = 7;
  expect(readyForPicture(engine,stars)).toBe(false);
  session.obs.shaderDebugMode = 0;
  expect(parse(['look','--march','whole']).flags.on).toBe('soft');
  expect(()=>parse(['look','--march','invalid'])).toThrow('split');
  session.renderer.bodies = {};
  expect(readyForPicture(engine,telemetry)).toBe(true);
  expect(readyForPicture(engine,{...telemetry,preparing:true})).toBe(false);
  expect(readyForPicture({...engine,arriving:{}},telemetry)).toBe(false);
  session.obs.shaderDebugMode = 7;
  expect(readyForPicture(engine,telemetry)).toBe(false);
  expect(preview(session,{width:96,height:64},512,'whole')).toEqual({gasMapPx:64,march:'whole',landLayers:1,quality:'laptop_32k'});
  expect(dustVolume.kernelSplit).toBe('whole');
  dustVolume.setScene({key:'a',vol:[73]});
  expect(input).toEqual({key:'a|map=64',vol:[73],gasMapPx:64});
});

import { parse, verbs, wordsOf } from '../../src/ui/verbs.mjs';
import { resource } from '../../tools/look/resources.mjs';
import { profile } from '../../tools/look/profile.mjs';
import { EventEmitter } from 'node:events';

it('keeps every documented command executable or explicitly reserved',()=>{
  for (const v of verbs) {
    const example = wordsOf(v.example).map(x=>x==='NAME' ? 'a'.repeat(24) : x);
    if (!v.on.length) expect(()=>parse(example)).toThrow('reserved');
    else expect(parse(example).name).toBe(v.name);
  }
});

it('reads an actual row range and saves a packed float texture through a stand-in page',async()=>{
  const out = '.texture-'+process.pid+'.f32';
  const read = async (args,answers) => {
    const page = {evaluate:async (_,input)=> {
      const answer = answers.shift();
      return typeof answer === 'function' ? answer(input) : answer;
    }};
    return resource(page,parse(args),async()=>{});
  };
  const row = Buffer.from(Float32Array.of(2,3,4,5).buffer).toString('base64');
  try {
    const items = [{name:'light',bytes:32,readable:true}];
    const a = await read(['buffer','read','light','--rows','4:8','--after','dust march'],
      [items,{sources:[]},({from,size,flags})=>{
        expect([from,size,flags.after]).toEqual([16,16,'dust march']);
        return row;
      }]);
    expect(a.rows).toEqual([2,3,4,5]);
    const b = await read(['texture','read','depth','--out',out],
      [[{name:'depth',width:2,height:2,format:'r32float',readable:true}],row]);
    expect(b).toMatchObject({channels:1,nonFinite:0});
    expect(readFileSync(out).toString('base64')).toBe(row);
  } finally { if (existsSync(out)) unlinkSync(out); }
});
it('returns a browser CPU profile and uses its samples when comparing two builds',async()=>{
  const client = new EventEmitter(), out = '.profile-'+process.pid+'.cpuprofile';
  const data = {startTime:1,endTime:1001,nodes:[{id:1,callFrame:{functionName:'draw',lineNumber:1}}],samples:[1],timeDeltas:[1000]};
  let detached = false;
  client.detach = async()=>{detached=true;};
  client.send = async name=>{
    if (name==='Tracing.end') client.emit('Tracing.tracingComplete');
    if (name==='Profiler.stop') return {profile:data};
    return {usedSize:50};
  };
  const page = {context:()=>({newCDPSession:async()=>client}),evaluate:async (_,since)=>since===undefined?0:{jobs:[],longTasks:[]}};
  try {
    const result = await profile(page,parse(['profile','cpu','--seconds','.001','--out',out]));
    expect(result.functions[0]).toMatchObject({name:'draw',selfMs:1});
    expect(JSON.parse(readFileSync(out,'utf8'))).toEqual(data);
    expect(compare([out,out],{})).toEqual([]);
    expect(detached).toBe(true);
  } finally { if (existsSync(out)) unlinkSync(out); }
});

import { levelCounts } from '../../tools/look/preview.mjs';
it('returns the numbers behind each level of the octree overlay',()=>{
  expect(levelCounts([{level:1,missing:true},{level:1,missing:false},{level:2,missing:true}]))
    .toEqual({cells:3,levels:{1:{count:2,missing:1},2:{count:1,missing:1}}});
  expect(levelCounts([{level:4,weight:.3},{level:4,weight:.4}])).toEqual({cells:2,levels:{4:{count:2,weight:.7}}});
});

import { permitted } from '../../tools/look/guard.mjs';
it('requires a lane, lock and both stop checks before any real-device work',()=>{
  const env = {GPU_LANE:'test',GALAXY_GPU_LOCK:'unused-lock',GPU_STOP_FILE:'unused-stop-'+process.pid};
  expect(permitted(env)).toBe(env.GALAXY_GPU_LOCK);
  for (const key of Object.keys(env)) expect(()=>permitted({...env,[key]:undefined})).toThrow('Chip stopped');
  for (const key of ['GPU_JOB_STOP','GPU_STOP_FILE']) expect(()=>permitted({...env,[key]:'package.json'})).toThrow('Chip stopped');
});

import { watchPipelines } from '../../tools/look/record.mjs';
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

import { DustVolume } from '../../src/engine/volume/dust-volume';
import { vi } from 'vitest';
it('compiles the existing whole-ray march alone for software and keeps all split kernels when requested',async()=>{
  const labels = [];
  const device = {createComputePipelineAsync:async d=>{labels.push(d.label);return d;},
    createPipelineLayout:d=>d,createBindGroupLayout:d=>d,createShaderModule:d=>d};
  vi.stubGlobal('GPUShaderStage',{COMPUTE:4});
  try {
    for (const kernelSplit of ['whole',true,false]) {
      labels.length = 0;
      const v = Object.assign(Object.create(DustVolume.prototype),{device,kernelSplit,enabled:false});
      expect(v.making).toBe(true);
      await v.makeMarch({});
      expect(v.making).toBe(false);
      v.enabled = true; v.vt = {awaiting:true};
      expect(v.making).toBe(true);
      expect(labels.includes('main')).toBe(kernelSplit!==true);
      expect(labels.includes('ks_denseN')).toBe(kernelSplit!=='whole');
      expect(!!v.ksPipes).toBe(kernelSplit!=='whole');
    }
  } finally { vi.unstubAllGlobals(); }
});

import { materialColour } from '../../src/ui/view-picture';
import { SUBSTANCES } from '../../src/kinds/planet/land/spectra';
it('keeps all ground substances distinguishable from each other and from a missing page',()=>{
  const names = [...Object.keys(SUBSTANCES),'water','painted','missing'];
  expect(new Set(names.map(k=>materialColour(k).join(','))).size).toBe(names.length);
  expect(materialColour('missing')).toEqual([255,255,255]);
});

import { bodyPlanes } from '../../src/engine/body/planes';
import { distancesKm, readMarch } from '../../src/engine/view-pixels';
it('copies distance and march planes across padded rows without dispatching a shader',async()=>{
  vi.stubGlobal('GPUTextureUsage',{STORAGE_BINDING:8,TEXTURE_BINDING:4,COPY_SRC:1});
  vi.stubGlobal('GPUBufferUsage',{MAP_READ:1,COPY_DST:8});
  vi.stubGlobal('GPUMapMode',{READ:1});
  let destroyed = 0;
  const bytes = new Float32Array(128);
  const device = {
    createTexture:t=>({...t,width:t.size[0],height:t.size[1]}),
    createBuffer:({size})=>{
      expect(size).toBe(512);
      return {mapAsync:async()=>{},getMappedRange:()=>bytes.buffer,destroy(){destroyed++;}};
    },
    createCommandEncoder:()=>({copyTextureToBuffer:(_,{bytesPerRow})=>expect(bytesPerRow).toBe(256),finish(){}}),
    queue:{submit(){}},
  };
  try {
    const planes = bodyPlanes(device,2,2);
    expect(planes.dist).toMatchObject({format:'r32float',usage:13});
    expect(planes.light.usage).toBe(12);
    bytes.set([7,8]);bytes.set([11,12],64);
    expect([...await distancesKm(device,planes.dist)]).toEqual([7,8,11,12]);
    bytes[3]=1; bytes[7]=2; bytes[67]=3; bytes[71]=4;
    expect((await readMarch(device,{width:2,height:2},false)).numbers).toEqual({rays:4,steps:10,maxSteps:4});
    expect(destroyed).toBe(2);
  } finally { vi.unstubAllGlobals(); }
});

import { waitForEngine } from '../../tools/look/preview.mjs';
it('waits for the engine or its fault after navigation commits, respecting the requested wait',async()=>{
  const calls = [];
  const page = {goto:async (url,opts)=>calls.push([url,opts]),waitForFunction:async (fn,arg,opts)=>{
    vi.stubGlobal('window',{__interface:{digicam:{fault:'failed'}}});
    try { calls.push([fn(),opts]); } finally { vi.unstubAllGlobals(); }
  }};
  await waitForEngine(page,'local',190000);
  expect(calls).toEqual([['local',{waitUntil:'commit',timeout:190000}],['failed',{timeout:190000}]]);
});
