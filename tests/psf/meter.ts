import { TelescopePass } from '../../src/engine/gpu/telescope';
import { resolveWgslModule } from '../../src/engine/gpu/wgsl-modules';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import packed from '../../src/engine/volume/shaders/packed-light.wgsl?raw';
import histogram from '../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import lightReading from '../../src/engine/camera/shaders/light-reading.wgsl?raw';
import bins from '../../src/engine/camera/shaders/meter-bins.wgsl?raw';
import splats from '../../src/engine/points/shaders/splat-types.wgsl?raw';
import abi from '../../src/generated/shaders/abi.wgsl?raw';
import constants from '../../src/generated/shaders/constants.wgsl?raw';
import { read } from './read';

/** The image and the light meter's bins, from the telescope's metering last
 * pass and from the separate passes. The frame ends inside a 4x4 block. */
export async function meter(survey:keyof typeof SURVEY_PRESETS, pixelScaleArcsec?:number) {
  const device = window.__galaxyRenderer!.device!, width = 301, height = 203;
  const pass = new TelescopePass(device,width,height);
  const { UNIFORM, STORAGE, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
  const uniform = (floats:number, set:Record<number,number[]>) => {
    const data = new Float32Array(floats), buffer = device.createBuffer({size:4*floats,usage:UNIFORM|COPY_DST});
    for (const [at,values] of Object.entries(set)) data.set(values,Number(at));
    device.queue.writeBuffer(buffer,0,data);
    return buffer;
  };
  // screen_cfg, flux_cfg and display_weights; Auto with centre metering.
  const obs = uniform(80,{24:[width,height],28:[1],44:[1,1,1]}), program = uniform(48,{0:[2,1]});
  const hist = device.createBuffer({size:768,usage:STORAGE|COPY_SRC|COPY_DST});
  pass.prepare({camera:cameras[SURVEY_PRESETS[survey].camera],survey:SURVEY_PRESETS[survey],pixelScaleArcsec});
  pass.bindMeter(obs,program,hist);
  const stride = Math.ceil(width/16)*16, plane = new Float32Array(stride*height*4);
  let seed = 1;
  const random = () => (seed = seed*48271%2147483647)/2147483647;
  for (let i=0; i<plane.length; i+=4) plane.set([1,2,3].map(k=>k*random()**8*20*(random()<.002?500:1)).concat(random()),i);
  device.queue.writeBuffer(pass.input,0,plane);
  const pipe = device.createComputePipeline({layout:'auto',compute:{entryPoint:'build_lum_histogram',module:device.createShaderModule({
    code:resolveWgslModule('hist.wgsl',{'hist.wgsl':histogram,'engine/camera/shaders/light-reading.wgsl':lightReading,'engine/camera/shaders/meter-bins.wgsl':bins,'engine/volume/shaders/packed-light.wgsl':packed,'engine/points/shaders/splat-types.wgsl':splats,
      'generated/shaders/abi.wgsl':abi,'generated/shaders/constants.wgsl':constants})})}});
  const group = device.createBindGroup({layout:pipe.getBindGroupLayout(0),
    entries:[obs,program,pass.result,hist].map((buffer,binding)=>({binding,resource:{buffer}}))});
  const draw = async (fused:boolean) => {
    const enc = device.createCommandEncoder();
    enc.clearBuffer(hist);
    pass.encode(enc,undefined,undefined,undefined,true,fused);
    if (!fused) {
      const p = enc.beginComputePass();
      p.setPipeline(pipe); p.setBindGroup(0,group);
      p.dispatchWorkgroups(Math.ceil(width/64),Math.ceil(height/64)); p.end();
    }
    const out = device.createBuffer({size:768,usage:MAP_READ|COPY_DST});
    enc.copyBufferToBuffer(hist,0,out,0,768);
    const image = await read(device,enc,pass.result,width*height);
    await out.mapAsync(GPUMapMode.READ);
    return {fused:pass.metered,image,bins:[...new Uint32Array(out.getMappedRange())]};
  };
  const separate = await draw(false), fused = await draw(true);
  pass.destroy();
  let error = 0;
  separate.image.forEach((a,k)=>a.forEach((v,i)=>{error = Math.max(error,Math.abs(fused.image[k]![i]!-v)/Math.max(1,v));}));
  return {fused:[separate.fused,fused.fused],error,
    blocks:separate.bins.slice(64,128).reduce((a,b)=>a+b,0),
    moved:[0,64,128].map(at=>separate.bins.slice(at,at+64).reduce((s,v,i)=>s+Math.abs(v-fused.bins[at+i]!),0)),
    total:[0,64,128].map(at=>separate.bins.slice(at,at+64).reduce((s,v)=>s+v,0))};
}
