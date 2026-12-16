import {edgeSlope} from './halation-mc';
import code from '../../shaders/photometric/halation.wgsl?raw';
import {stencils,type HalationOptions,type Spectrum} from './halation';
import type {Medium} from './device';

interface Level {
  field:GPUBuffer;
  result:GPUBuffer;
  taps:GPUBuffer;
  info:GPUBuffer;
  width:number;
  height:number;
  stride:number;
}

export class HalationPass {
  private reduce:GPUComputePipeline;
  private convolve:GPUComputePipeline;
  private levels:Level[]=[];
  private key='';
  private flat=new Float32Array(12);

  private static cache=new WeakMap<GPUDevice,{reduce:GPUComputePipeline;convolve:GPUComputePipeline}>();

  static async warmup(device:GPUDevice) {
    if (this.cache.has(device)) return;
    const module=device.createShaderModule({code,label:'Film transport'});
    const pipeline=(entryPoint:string)=>device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint}});
    const [reduce,convolve]=await Promise.all([pipeline('reduceField'),pipeline('convolve')]);
    if (!this.cache.has(device)) this.cache.set(device,{reduce,convolve});
  }

  static prepare(device:GPUDevice) {
    const existing=this.cache.get(device);
    if (existing) return existing;
    const module=device.createShaderModule({code,label:'Film transport'});
    const pipeline=(entryPoint:string)=>device.createComputePipeline({layout:'auto',compute:{module,entryPoint}});
    const programs={reduce:pipeline('reduceField'),convolve:pipeline('convolve')};
    this.cache.set(device,programs);
    return programs;
  }

  // Different speed records see the same incident light. Only the owner
  // allocates and reduces the pyramid. Always resolve its current buffers
  // at encode time, since it can switch stocks between 800T frames.
  constructor(private device:GPUDevice,private incident?:HalationPass) {
    const programs=HalationPass.prepare(device);
    this.reduce=programs.reduce;
    this.convolve=programs.convolve;
  }

  destroy() {
    this.levels.forEach(({field,result,taps,info},i)=>{
      if (i) { if (!this.incident) field.destroy(); result.destroy(); }
      taps.destroy(); info.destroy();
    });
    this.levels=[];
    this.key='';
  }

  configure(stock:Medium,params:Float32Array,field:GPUBuffer,result:GPUBuffer,sources?:Spectrum[],lineNm?:number,speed=0,options?:HalationOptions) {
    const key=stock.id+':'+params[6]+':'+params[2]+':'+lineNm+':'+JSON.stringify([sources,options]);
    if (key!==this.key) {
      const fieldDependent=stock.id==='cinestill';
      const {flat,levels}=stencils(stock,params[2]!,sources,lineNm,speed,fieldDependent,options);
      this.flat=flat;
      const buffer=(size:number,usage:number=GPUBufferUsage.STORAGE)=>this.device.createBuffer({
        size,usage:usage|GPUBufferUsage.COPY_DST});
      let width=params[0]!, height=params[1]!;
      this.destroy();
      levels.forEach((values,i)=>{
        const stride=i ? width : Math.ceil(width/16)*16;
        const info=buffer(48,GPUBufferUsage.UNIFORM);
        const taps=buffer(Math.max(144,values.byteLength));
        const prev=this.levels[i-1];
        this.device.queue.writeBuffer(info,0,new Int32Array([width,height,stride,values.length/(fieldDependent ? 72 : 36),
          prev?.width??0,prev?.height??0,prev?.stride??0,+(i===levels.length-1)]));
        const scale=fieldDependent ? params[2]!*2**i/(edgeSlope*params[6]!) : 0;
        this.device.queue.writeBuffer(info,32,new Float32Array([scale,params[0]!/2**i,params[1]!/2**i,0]));
        if (values.length) this.device.queue.writeBuffer(taps,0,values);
        this.levels.push({width,height,stride,info,taps,
          field:i && !this.incident ? buffer(width*height*16) : field,result:i ? buffer(width*height*16) : result});
        width=Math.ceil(width/2); height=Math.ceil(height/2);
      });
      this.key=key;
    }
    // Spectral basis response for the exposure meter.
    params.set(this.flat,4*1021);
  }

  encode(pass:GPUComputePassEncoder,meter:GPUBuffer) {
    const run=(pipeline:GPUComputePipeline,l:Level,buffers:GPUBuffer[])=>{
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))}));
      pass.dispatchWorkgroups(Math.ceil(l.width/8),Math.ceil(l.height/8));
    };
    if (!this.incident) this.levels.forEach((l,i)=>{
      if (i) run(this.reduce,l,[l.info,this.levels[i-1]!.field,l.field]);
    });
    for(let i=this.levels.length-1;i>=0;i--) {
      const l=this.levels[i]!;
      const input=(this.incident??this).levels[i]!.field;
      run(this.convolve,l,[l.info,input,l.result,l.taps,meter,this.levels[i+1]?.result??input]);
    }
  }
}
