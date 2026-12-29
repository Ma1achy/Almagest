import { computePipeline } from '../gpu/pipelines';
import {edgeSlope} from './halation-mc';
import code from '../../shaders/photometric/halation.wgsl?raw';
import {stencils,type HalationOptions,type Spectrum} from './halation';
import type {Medium} from './device';

interface Level {
  field:GPUBuffer;
  result:GPUBufferBinding[];
  taps:GPUBuffer;
  info:GPUBuffer;
  width:number;
  height:number;
  stride:number;
}

// Live transport keeps the strongest taps of each level up to this share of
// the level's weight, the same taps at every speed. The rest move to the
// kept tap of nearest radius, so each level keeps its sum and the exposure
// its energy. stencils() itself stays exact.
export const HALO_ENERGY=.995;

export function truncateTaps(rows:Float32Array<ArrayBuffer>[],record:number):Float32Array<ArrayBuffer>[] {
  const taps=rows[0]!.length/record;
  const weight=(k:number)=>k%36>=4;
  const energy=new Float64Array(taps);
  for (const row of rows) for (let t=0;t<taps;t++) for (let k=0;k<record;k++)
    if (weight(k)) energy[t]!+=Math.abs(row[t*record+k]!);
  const total=energy.reduce((a,v)=>a+v,0);
  const order=[...energy.keys()].sort((a,b)=>energy[b]!-energy[a]!);
  const keep:number[]=[];
  let sum=0;
  for (const t of order) {
    if (sum>=HALO_ENERGY*total) break;
    keep.push(t);
    sum+=energy[t]!;
  }
  if (keep.length===taps || !keep.length) return rows;
  keep.sort((a,b)=>a-b);
  const radius=(t:number)=>Math.hypot(rows[0]![t*record]!,rows[0]![t*record+1]!);
  return rows.map(row=>{
    const out=new Float32Array(keep.length*record);
    keep.forEach((t,i)=>out.set(row.subarray(t*record,(t+1)*record),i*record));
    for (let t=0;t<taps;t++) {
      if (keep.includes(t)) continue;
      let near=0;
      for (let i=1;i<keep.length;i++)
        if (Math.abs(radius(keep[i]!)-radius(t))<Math.abs(radius(keep[near]!)-radius(t))) near=i;
      for (let k=0;k<record;k++) if (weight(k)) out[near*record+k]!+=row[t*record+k]!;
    }
    return out;
  });
}

export class HalationPass {
  private reduce:GPUComputePipeline;
  private convolve:GPUComputePipeline;
  private layered:GPUComputePipeline;
  private levels:Level[]=[];
  private owned:GPUBuffer[]=[];
  private key='';
  private flat=new Float32Array(12);
  // Bind groups by pipeline and buffer identities, rebuilt with the levels.
  private groups=new Map<string,GPUBindGroup>();
  private ids=new WeakMap<object,number>();
  private nextId=0;

  private static cache=new WeakMap<GPUDevice,{reduce:GPUComputePipeline;convolve:GPUComputePipeline;layered:GPUComputePipeline}>();

  static ready(device:GPUDevice) { return this.cache.has(device); }

  static async warmup(device:GPUDevice,urgent=false) {
    if (this.cache.has(device)) return;
    const module=device.createShaderModule({code,label:'Film transport'});
    const pipeline=(entryPoint:string)=>computePipeline(device,`film ${entryPoint}`,{layout:'auto',compute:{module,entryPoint}},urgent);
    const [reduce,convolve,layered]=await Promise.all([pipeline('reduceField'),pipeline('convolve'),pipeline('convolveLayers')]);
    if (!this.cache.has(device)) this.cache.set(device,{reduce,convolve,layered});
  }

  static prepare(device:GPUDevice) {
    const existing=this.cache.get(device);
    if (existing) return existing;
    const module=device.createShaderModule({code,label:'Film transport'});
    const pipeline=(entryPoint:string)=>device.createComputePipeline({layout:'auto',compute:{module,entryPoint}});
    const programs={reduce:pipeline('reduceField'),convolve:pipeline('convolve'),layered:pipeline('convolveLayers')};
    this.cache.set(device,programs);
    return programs;
  }

  // One incident pyramid for all speeds. The finer level reads three
  // parent images in one dispatch and reuses every incident fetch.
  constructor(private device:GPUDevice) {
    const programs=HalationPass.prepare(device);
    this.reduce=programs.reduce;
    this.convolve=programs.convolve;
    this.layered=programs.layered;
  }

  destroy() {
    for (const buffer of this.owned) buffer.destroy();
    this.owned=[];
    this.levels=[];
    this.groups.clear();
    this.key='';
  }

  configure(stock:Medium,params:Float32Array,field:GPUBuffer,result:GPUBuffer[],sources?:Spectrum[],lineNm?:number,options?:HalationOptions,rows?:GPUBuffer) {
    const key=stock.id+':'+params[6]+':'+params[2]+':'+lineNm+':'+JSON.stringify([sources,options]);
    if (key!==this.key) {
      const fieldDependent=result.length===3;
      const exact=result.map((_,speed)=>stencils(stock,params[2]!,sources,lineNm,speed,fieldDependent,options));
      const record=fieldDependent ? 72 : 36;
      const kept=exact[0]!.levels.map((_,i)=>truncateTaps(exact.map(p=>p.levels[i]!),record));
      const plans=exact.map((p,speed)=>({flat:p.flat,levels:kept.map(rows=>rows[speed]!)}));
      const {flat,levels}=plans[0]!;
      this.flat=flat;
      const buffer=(size:number,usage:number=GPUBufferUsage.STORAGE)=>{
        const b=this.device.createBuffer({ label: 'halation',size,usage:usage|GPUBufferUsage.COPY_DST});
        this.owned.push(b);
        return b;
      };
      let width=params[0]!, height=params[1]!;
      this.destroy();
      levels.forEach((values,i)=>{
        const stride=i ? width : Math.ceil(width/16)*16;
        const info=buffer(48,GPUBufferUsage.UNIFORM);
        const taps=buffer(Math.max(144,values.byteLength*plans.length));
        const prev=this.levels[i-1];
        this.device.queue.writeBuffer(info,0,new Int32Array([width,height,stride,values.length/(fieldDependent ? 72 : 36),
          prev?.width??0,prev?.height??0,prev?.stride??0,+(i===levels.length-1)]));
        const scale=fieldDependent ? params[2]!*2**i/(edgeSlope*params[6]!) : 0;
        this.device.queue.writeBuffer(info,32,new Float32Array([scale,params[0]!/2**i,params[1]!/2**i,0]));
        plans.forEach((plan,speed)=>{
          const row=plan.levels[i]!;
          if(row.length!==values.length) throw Error('Inconsistent film stencil layout');
          if(row.length) this.device.queue.writeBuffer(taps,speed*row.byteLength,row);
        });
        // Reduction finishes before synthesis runs from coarse to fine.
        // The first two reductions can use the unused full-resolution
        // output and prefix workspace. Synthesis reads level 2 before
        // overwriting rows with level 1, then writes the final outputs.
        const incident=i===1 ? result[0] : i===2 ? rows : undefined;
        const workspace=i===1 ? rows : i===2 ? result[1] : undefined;
        const bytes=width*height*16;
        const alignment=this.device.limits.minStorageBufferOffsetAlignment;
        const pitch=Math.ceil(bytes/alignment)*alignment;
        const images=result.map((b,speed):GPUBufferBinding=>{
          if (!i) return {buffer:b};
          if (workspace && pitch*result.length<=workspace.size) {
            return {buffer:workspace,offset:speed*pitch,size:bytes};
          }
          return {buffer:buffer(bytes)};
        });
        this.levels.push({width,height,stride,info,taps,
          field:i ? incident ?? buffer(bytes) : field,result:images});
        width=Math.ceil(width/2); height=Math.ceil(height/2);
      });
      this.key=key;
    }
    // Spectral basis response for the exposure meter.
    params.set(this.flat,4*1021);
  }

  encode(pass:GPUComputePassEncoder,meter:GPUBuffer,dispatch:GPUBuffer) {
    const run=(pipeline:GPUComputePipeline,l:Level,buffers:(GPUBuffer|GPUBufferBinding)[])=>{
      pass.setPipeline(pipeline);
      const id=(o:object)=>{
        let n=this.ids.get(o);
        if (n===undefined) this.ids.set(o,n=this.nextId++);
        return n;
      };
      const key=[pipeline,...buffers].map(id).join(',');
      let group=this.groups.get(key);
      if (!group) {
        group=this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:buffers.map((b,binding)=>({binding,resource:'buffer' in b ? b : {buffer:b}}))});
        this.groups.set(key,group);
      }
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroupsIndirect(dispatch,16*(5+this.levels.indexOf(l)));
    };
    this.levels.forEach((l,i)=>{
      if (i) run(this.reduce,l,[l.info,this.levels[i-1]!.field,l.field]);
    });
    for(let i=this.levels.length-1;i>=0;i--) {
      const l=this.levels[i]!;
      const parent=this.levels[i+1]?.result;
      const buffers=[l.info,l.field,l.result[0]!,l.taps,meter,parent?.[0]??l.field];
      if(l.result.length===3) {
        buffers.push(l.result[1]!,l.result[2]!,parent?.[1]??l.field,parent?.[2]??l.field);
        run(this.layered,l,buffers);
      } else run(this.convolve,l,buffers);
    }
  }
}
