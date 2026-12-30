import { succeeded } from '../../../../core/result';
import { broken } from '../../../../core/result';
import { compiled, computePipeline } from '../../gpu/pipelines.gpu';
import {edgeSlope} from './mc';
import code from './pass.wgsl?raw';
import { FILM_SLOT, slotOffset } from '../layout';
import {stencils,type HalationOptions,type Spectrum} from '../halation';
import type {Medium} from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import { truncateTaps } from './taps';

interface Level {
  field:GPUBuffer;
  result:GPUBufferBinding[];
  taps:GPUBuffer;
  info:GPUBuffer;
  width:number;
  height:number;
  stride:number;
}

export class HalationPass {
  private reduce:GPUComputePipeline;
  private convolve:GPUComputePipeline;
  private layered:GPUComputePipeline;
  private levels:Level[]=[];
  private owned:GPUBuffer[]=[];
  private key='';
  private flat=new Float32Array(12);
  private groups=new Map<string,GPUBindGroup>();
  private ids=new WeakMap<object,number>();
  private nextId=0;

  private static cache=new WeakMap<GPUDevice,{reduce:GPUComputePipeline;convolve:GPUComputePipeline;layered:GPUComputePipeline}>();

  static ready(device:GPUDevice) { return this.cache.has(device); }

  static async warmup(device:GPUDevice,urgent=false) {
    if (this.cache.has(device)) return succeeded(undefined);
    const module=device.createShaderModule({code,label:'Film transport'});
    const pipeline=(entryPoint:string)=>computePipeline(device,`film ${entryPoint}`,{layout:'auto',compute:{module,entryPoint}},urgent);
    const result = await compiled([pipeline('reduceField'),pipeline('convolve'),pipeline('convolveLayers')]);
    if (!result.ok) return result;
    const [reduce, convolve, layered] = result.value;
    if (!this.cache.has(device)) this.cache.set(device,{reduce,convolve,layered});
    return succeeded(undefined);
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
          if(row.length!==values.length) broken('Inconsistent film stencil layout');
          if(row.length) this.device.queue.writeBuffer(taps,speed*row.byteLength,row);
        });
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
    params.set(this.flat, slotOffset(FILM_SLOT.halationFlatStart));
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
