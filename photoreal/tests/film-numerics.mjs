// Start npm run dev, then node tests/film-numerics.mjs [chromium webkit metal].
// Compile the production functions and exercise the complete FilmPass separately.
import {chromium,webkit,devices} from 'playwright';

async function probe() {
  const {default:code}=await import('/src/shaders/photometric/film.wgsl?raw');
  const {FilmPass}=await import('/src/photometric/film/pass.ts');
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter || adapter.info?.isFallbackAdapter)throw Error('Hardware WebGPU required');
  const device=await adapter.requestDevice();
  const B=GPUBufferUsage, T=GPUTextureUsage;
  device.pushErrorScope('validation');
  const module=device.createShaderModule({code:code+`
    @compute @workgroup_size(1)
    fn probe() {
      let u = src[0].xyz;
      dst[0] = vec4f(gaussian(u,vec3f(0)),1);
      dst[1] = vec4f(printRatio(src[1].xyz,vec3f(.01),4.555556),1);
      dst[2] = vec4f(doseIndex(src[2].xyz,vec3f(1),src[2].w),1);
      dst[3] = vec4f(encodeRGB(u),1);
      dst[4] = vec4f(transmission(src[1].xyz),1);
    }`});
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'probe'}});
  const input=device.createBuffer({size:48,usage:B.STORAGE|B.COPY_DST});
  device.queue.writeBuffer(input,0,Float32Array.of(0,1,.5,0,-65504,0,65504,0,0,65504,3e38,100));
  const output=device.createBuffer({size:80,usage:B.STORAGE|B.COPY_SRC});
  async function read(enc,size,copy,floatBytes=size){
    const staging=device.createBuffer({size,usage:B.COPY_DST|B.MAP_READ});
    copy(staging);
    device.queue.submit([enc.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const result=new Float32Array(staging.getMappedRange()).slice();
    staging.destroy();
    if(!result.subarray(0,floatBytes/4).every(Number.isFinite))throw Error('Non-finite f32 at '+result.findIndex(x=>!Number.isFinite(x)));
    return result;
  }
  const cmd=device.createCommandEncoder();
  const pass=cmd.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:1,resource:{buffer:input}},{binding:2,resource:{buffer:output}}]}));
  pass.dispatchWorkgroups(1);
  pass.end();
  const result=await read(cmd,80,b=>cmd.copyBufferToBuffer(output,0,b,0,80));
  if(!(result[16]>1 && result[17]===1 && result[18]<1e-30))throw Error('Transmission '+result);
  const expected=[Math.sqrt(66*Math.LN2),0,Math.sqrt(2*Math.LN2),1,0,.18,1,1,0,256,256,1,0,1,.735357,1];
  if(expected.some((x,i)=>Math.abs(x-result[i])>.001))throw Error('Film functions: '+result);

  // Exercise padded rows, both shutter paths, integral dye transfer and f16 scan.
  const size=[17,9], pitch=256;
  const scene=device.createTexture({size,format:'rgba32float',usage:T.COPY_DST|T.COPY_SRC});
  const target=device.createTexture({size,format:'rgba16float',usage:T.RENDER_ATTACHMENT|T.COPY_SRC});
  const film=new FilmPass(device,...size,target.format);
  const pixels=new Float32Array(size[0]*size[1]*4);
  async function frame(id,flux,automatic,tracking,metering,bad=false){
    pixels.fill(flux);
    if(bad)pixels.set([NaN,Infinity,-Infinity],4*76);
    device.queue.writeTexture({texture:scene},pixels,{bytesPerRow:size[0]*16},size);
    const enc=device.createCommandEncoder();
    film.encode(enc,scene,target.createView(),{id,seconds:360000,fNumber:1.8,frame:42,
      automatic,program:'Auto',tracking,metering,crop:1,cdPerUnit:1,skyCd:0});
    const offset=16+film.density.size;
    const data=await read(enc,offset+pitch*size[1],b=>{
      enc.copyBufferToBuffer(film.meter,0,b,0,16);
      enc.copyBufferToBuffer(film.density,0,b,16,film.density.size);
      enc.copyTextureToBuffer({texture:target},{buffer:b,offset,bytesPerRow:pitch},size);
    },offset);
    const half=new Uint16Array(data.buffer,offset);
    if(half.some(x=>(x&0x7c00)===0x7c00))throw Error('Non-finite scan '+id);
    if(!(data[0]>0 && data[1]>0 && half[3]===0x3c00))throw Error('Missing output '+id);
    return data[2];
  }
  for(const mode of ['centre','spot','whole']){
    const clean=await frame('portra',1,true,true,mode);
    // Reset adaptation between frames so history cannot conceal a bad mean.
    await frame('instant',0,true,true,mode);
    const dirty=await frame('portra',1,true,true,mode,true);
    if(Math.abs(clean-dirty)>.0005)throw Error(mode+' meter changed '+[clean,dirty]);
  }
  device.queue.writeBuffer(film.meter,8,Float32Array.of(NaN));
  await frame('portra',1,true,true,'whole');
  await frame('portra',NaN,true,false,'whole');
  await frame('portra',65504,false,false);
  await frame('instant',65504,false,true);
  await frame('imax_500t_50',3e38,true,true,'spot');
  film.destroy();
  const error=await device.popErrorScope();
  device.destroy();
  if(error)throw Error(error.message);
  return [adapter.info?.vendor,adapter.info?.architecture,'finite'];
}
for(const name of process.argv.length>2?process.argv.slice(2):['chromium','webkit','metal']){
  const phone=name==='webkit';
  const browser=await (phone?webkit:chromium).launch(phone?{}:{
    ...(name==='metal'?{channel:'chrome'}:{executablePath:process.env.CHROMIUM_PATH}),
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=metal']});
  try {
    const page=await browser.newPage(phone?devices['iPhone 13']:{});
    await page.goto(new URL('/data/devices/film.json',process.env.FILM_URL??'http://127.0.0.1:5178').href);
    console.log(name,await page.evaluate(probe));
  } finally {await browser.close()}
}
