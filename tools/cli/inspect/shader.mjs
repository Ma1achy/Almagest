import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { nearest,usage } from '../../../src/ui/verbs.mjs';
import { settings } from '../session/driver.mjs';
import { dispatch } from './dispatch.mjs';
import { scalar } from '../../../src/ui/drawing/rows/decode.dev.mjs';

export function describe(code) {
  const bytes = Buffer.byteLength(code);
  const reflected = new WgslReflect(code);
  const bindings = ['uniforms','storage','textures','samplers'].flatMap(kind=>reflected[kind].map(v=>({
    kind, name:v.name, group:v.group, binding:v.binding, access:v.access, type:v.type.name, bytes:v.type.size,
  })));
  const privateVars = [...code.replace(/\/\/.*$/gm,'').matchAll(/var\s*<\s*private\s*>\s*(\w+)\s*:\s*([^;=]+)/g)];
  const fields = privateVars.map(([,name,type])=>name+': '+type+',').join('\n');
  const privateBytes = fields ? new WgslReflect(code+'\nstruct PrivateSize { '+fields+' }').structs.at(-1)
    .members.reduce((sum,m)=>sum+m.size,0) : 0;
  return { bytes, bindings, privateBytes, entry:Object.fromEntries(['compute','vertex','fragment'].map(kind=>[kind,reflected.entry[kind].map(x=>x.name)])) };
}
export function dispatchInput(code,input) {
  if (!input || typeof input !== 'object') usage('Use an object with entry, groups and bindings');
  const entry = input.entry ?? 'main', groups = input.groups ?? [1,1,1];
  if (!Array.isArray(groups) || !groups.length || groups.length>3 || groups.some(x=>!Number.isSafeInteger(x)||x<1) || groups.reduce((a,b)=>a*b,1)>256)
    usage('Use groups [x,y,z] with at most 256 workgroups');
  const info = new WgslReflect(code);
  const kernel = info.entry.compute.find(k=>k.name===entry);
  if (!kernel) usage('Choose a compute entry from ' + info.entry.compute.map(k=>k.name).join(', '));
  const rows = [];
  for (const [group,entries] of Object.entries(input.bindings ?? {})) {
    if (!/^\d+$/.test(group)) usage('Use numeric bind groups');

    for (const [key,{type,data}] of Object.entries(entries)) {
      if (!/^\d+$/.test(key) || !Object.hasOwn(scalar,type) || !Array.isArray(data) || !data.every(Number.isFinite))
        usage('Use numbered bindings with type f32, u32 or i32 and numeric data');
      const resource = kernel.resources.find(v=>v.group===+group && v.binding===+key);
      if (!resource || !(info.uniforms.includes(resource) || info.storage.includes(resource))) usage('Choose an active buffer binding from shader text');
      if (!data.length || data.length*4 < resource.size) usage('Give enough words for '+resource.name);
      rows.push({group:+group,binding:+key,uniform:info.uniforms.includes(resource),type,data});
    }
  }
  for (const r of kernel.resources) if (!rows.some(row=>row.group === r.group && row.binding === r.binding))
    usage('Missing binding '+r.group+'.'+r.binding+' ('+r.name+'). Use a buffer-only compute kernel');
  return {code,entry,groups,rows};
}
function results({entry,groups,rows},output,interpreter) {
  const bindings = {};
  rows.forEach(({group,binding},i)=>{
    bindings[group] ??= {};
    bindings[group][binding] = output[i];
  });
  let nonFinite = 0;
  for (const rows of Object.values(bindings)) for (const key of Object.keys(rows)) {
    rows[key] = Array.from(rows[key],value=>{
      if (Number.isFinite(value)) return value;
      nonFinite++;
      return String(value);
    });
  }
  return { entry,groups,bindings,nonFinite,interpreter };
}
export function runShader(code,input) {
  const spec = dispatchInput(code,input);
  const bindings = {};
  const output = spec.rows.map(({group,binding,type,data})=>{
    bindings[group] ??= {};
    return bindings[group][binding] = new scalar[type](data);
  });
  const exec = new WgslExec(new WgslParser().parse(code));
  exec.dispatchWorkgroups(spec.entry,spec.groups,bindings);
  return results(spec,output,'wgsl_reflect');
}
async function source(files,key) {
  const { createServer } = await import('vite');
  const server = await createServer({...settings,server:{...settings.server,middlewareMode:true}});
  try {
    const {resolveWgslModule} = await server.ssrLoadModule('/src/engine/render/gpu/wgsl-modules.ts');
    return resolveWgslModule(key,Object.fromEntries(files.map(f=>[f,readFileSync('src/'+f,'utf8')])));
  } finally { await server.close(); }
}
export async function shader(host,on,[action,...parts],flags) {
  if (on !== 'twin' && !host.profiled) {
    throw Object.assign(Error(`shader ${action ?? 'list'} needs a visit that records graphics shaders (open without --page bare on chip or screen, or use --on twin).`), { status: 2, kind: 'missing-tool' });
  }
  const files = on === 'twin' ? readdirSync('src',{recursive:true}).map(String).filter(f=>f.endsWith('.wgsl')).sort()
    : await host.profiled.evaluate(()=>[...globalThis.deviceRecord.shaders.keys()]);
  const origin = on === 'twin' ? 'source with imports' : 'device';
  if (action === 'list') return { origin, kernels:files };
  const key = parts.join(' ');
  if (!['text','run'].includes(action)) usage('Use shader list, text or run');
  if (!files.includes(key)) usage('Unknown kernel. Try '+nearest(key,files));
  const code = on === 'twin' ? await source(files,key) : await host.profiled.evaluate(k=>globalThis.deviceRecord.shaders.get(k).code,key);
  if (action === 'run') {
    if (!flags.with) usage('Give --with rows.json');
    if (on === 'chip') usage('Use --on twin or --on soft to interpret small inputs');
    const input = JSON.parse(readFileSync(flags.with,'utf8'));
    if (on === 'twin') return runShader(code,input);
    const spec = dispatchInput(code,input);
    return results(spec,await host.profiled.evaluate(dispatch,{ key, entry:spec.entry, groups:spec.groups, rows:spec.rows }),'WebGPU');
  }
  if (flags.out) writeFileSync(flags.out, code);
  let information;
  try { information = describe(code); }
  catch (error) { information = { bytes:Buffer.byteLength(code), reflectionError:error.message }; }
  return { origin, name:key, code, ...information };
}
