import detector from '../../src/shaders/photometric/sky-and-lensing/detector.wgsl?raw';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';
import { detectorUniforms } from '../../src/photometric/observe/detector';
import type { OpticalGrid } from '../../src/photometric/observe/psf';
import { REGISTERED_BANDS } from '../../src/photometric/generated/config';

// Compile the native pixel integration and exposure path up to the mean
// source charge. No well, brighter-fatter, random draws, ADC or sky pedestal.
// Calibrate back to incident nMgy on the host with an independent flat.
function section(s:string,from:string,to:string) {
  const i=s.indexOf(from), j=s.indexOf(to,i+1);
  if(i<0 || j<0) throw Error('Detector tap no longer matches the shader');
  return s.slice(i,j);
}
export function detectorTap(device:GPUDevice, input:GPUBuffer, side:number) {
  const code = `
    ${section(types,'struct CameraOpticsUniform','\n}')}
    }
    struct Size { screen_cfg:vec2f }
    const obs=Size(vec2f(${side}));
    const auto_exp_ro=vec2f(1);
    @group(0) @binding(0) var<uniform> u_cam_opt:CameraOpticsUniform;
    @group(0) @binding(1) var<storage,read> telescope_flux:array<vec4f>;
    fn telescope_pixel(i:u32) -> vec4f { return telescope_flux[i]; }
    @group(0) @binding(2) var<storage,read_write> electrons:array<vec4f>;
    ${section(detector,'fn optical_at','fn column_spill')}
    ${section(detector,'fn exposure_dose',' + background;')}
      ;
      return mean;
    }
    @compute @workgroup_size(8,8)
    fn probe(@builtin(global_invocation_id) g:vec3u) {
      let p=vec2f(g.xy);
      let flux=pixel_flux(p,1.);
      let charge=expose(vec2i(p-obs.screen_cfg.xy/2.+u_cam_opt.opt0.xy),flux,1.,1.,1.,0u,1u);
      electrons[g.y*${side}u+g.x]=vec4f(charge,0);
    }`;
  const pipe=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'probe'}});
  const cfg=device.createBuffer({size:240,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const output=device.createBuffer({size:input.size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
  const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),
    entries:[cfg,input,output].map((buffer,binding)=>({binding,resource:{buffer}}))});
  const state=window.__galaxyViewer!.getState();
  return (enc:GPUCommandEncoder,{camera,survey}:OpticalGrid,field=0)=>{
    const data=new Float32Array(60);
    const obs={...state.obs,surveyPreset:survey.id ?? 'custom_bands' as const,
      bandIds:survey.id ? survey.bandIds : survey.wavelengthsUm.map(um=>REGISTERED_BANDS.find(
        b=>b.instrument===camera.instrument && b.effectiveWavelengthUm===um)?.id ?? 'custom') as [string,string,string]};
    detectorUniforms(data,camera,obs,state.camera,state.params,survey.wavelengthsUm,0);
    // The unused opt0.xy carries the origin of a local detector stamp.
    data[0]=field ? Math.round(field/Math.sqrt(data[51]!)) : 0;
    device.queue.writeBuffer(cfg,0,data);
    const pass=enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0,group);
    pass.dispatchWorkgroups(side/8,side/8);
    pass.end();
    const v=camera.vignetting;
    return {output,conversion:data[16]!,total:(a:Float32Array,k:number)=>a.reduce((sum,value,i)=>{
      const r2=(i%side-side/2+.5+data[0]!)**2+(Math.floor(i/side)-side/2+.5)**2;
      const flat=v ? 1-(v.edge-v.centre)/(1-v.centre)*Math.min(1,r2*data[51]!) : 1;
      return sum+value/(data[16+k]!*flat);
    },0)};
  };
}
