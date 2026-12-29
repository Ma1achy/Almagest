// Run under the project's golden.gpu_lock after bake-aces.py --fixtures DIR.
// Use the production uploader and WGSL, including the hardware sampler.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { freePort } from './free-port.mjs';

const server = await createServer({server: {host: '127.0.0.1', port: await freePort(), strictPort: true}});
await server.listen();
const browser = await chromium.launch({channel: 'chrome', args: [
  '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist',
]});
try {
  const page = await browser.newPage();
  await page.route('**/gate', route => route.fulfill({contentType: 'text/html', body: '<title>G7</title>'}));
  await page.goto(new URL('gate', server.resolvedUrls.local[0]).href);
  for (const name of ['srgb', 'p3']) {
    const data = readFileSync(resolve(process.argv[2], name+'.f32'));
    const stats = await page.evaluate(async ({name, values}) => {
      const {loadDisplayLut} = await import('/src/photometric/gpu/display.ts');
      const shader = (await import('/src/shaders/photometric/sky-and-lensing/aces.wgsl?raw')).default;
      const device = await (await navigator.gpu.requestAdapter()).requestDevice();
      const module = device.createShaderModule({code: shader + `
        @group(0) @binding(0) var<storage, read_write> pixels: array<vec4f>;
        @compute @workgroup_size(64)
        fn gate(@builtin(global_invocation_id) id: vec3u) {
          var rgb = pixels[id.x].rgb;
          if (id.x==10240u) { rgb = xyz_e_to_rec709(rgb); }
          let hdr = hdr_output(rgb, ${name==='p3'},false);
          pixels[id.x] = vec4f(aces_output(rgb, ${name==='p3'}),hdr.g);
        }`});
      const info = await module.getCompilationInfo();
      for (const msg of info.messages) if (msg.type==='error') throw Error(msg.lineNum+' '+msg.message);
      const pipe = await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'gate'}});
      const count = values.length/6;
      const src = new Float32Array(4*count);
      for (let i=0;i<count;i++) src.set(values.slice(i*6,i*6+3),4*i);
      const size = src.byteLength;
      const buffer = device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
      const read = device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      device.queue.writeBuffer(buffer,0,src);
      const bind = device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:[{binding:0,resource:{buffer}}, ...await loadDisplayLut(device,name==='p3'?'display-p3':'srgb')]});
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0,bind);
      pass.dispatchWorkgroups(count/64);
      pass.end();
      enc.copyBufferToBuffer(buffer,0,read,0,size);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const result = new Float32Array(read.getMappedRange());
      const max = [0,0,0];
      const worst = [];
      const grey = [], extended = [];
      for (let i=0;i<count;i++) {
        const block = Math.floor(i/4096);
        const err = Math.max(...[0,1,2].map(j=>Math.abs(result[4*i+j]-values[6*i+3+j])));
        if (!Number.isFinite(err)) throw Error('non-finite output');
        if (err>max[block]) {
          max[block]=err;
          worst[block]=values.slice(i*6,i*6+3);
        }
        if (block===2) {
          grey.push(result[4*i+1]);
          extended.push(result[4*i+3]);
        }
      }
      const declines = grey.filter((v,i)=>i && v<grey[i-1]).length;
      // A shoulder crosses half the mid-grey log slope on the descending side.
      const step = Math.log(2)*25/4095;
      const slopes = grey.slice(0,-64).map((v,i)=>Math.log(grey[i+64]/v)/(64*step));
      const half = slopes[Math.round(Math.log(.18*2**15)/step)-32]/2;
      const shoulders = slopes.filter((v,i)=>v<half && slopes[i-1]>=half).length;
      const {decodeSrgb} = await import('/src/photometric/gpu/display.ts');
      const linear = Array.from(result.slice(40960,40963),decodeSrgb);
      const rows = name==='srgb'
        ? [[.412390799,.357584339,.180480788],[.212639006,.715168679,.072192315],[.019330819,.11919478,.950532152]]
        : [[.486570949,.265667693,.198217285],[.228974564,.691738522,.079286914],[0,.045113382,1.043944369]];
      const [x,y,z] = rows.map(row=>{
        const t = row.reduce((sum,w,c)=>sum+w*linear[c],0)/row.reduce((a,b)=>a+b);
        return t>(6/29)**3 ? Math.cbrt(t) : t/(3*(6/29)**2)+4/29;
      });
      const lab = [500*(x-y),200*(y-z)];
      const peak = decodeSrgb(extended.at(-1));
      const hdrDeclines = extended.filter((v,i)=>i && v<extended[i-1]).length;
      const {configureOutput} = await import('/src/photometric/gpu/display.ts');
      const ctx = document.createElement('canvas').getContext('webgpu');
      const canvas = configureOutput(ctx,device,navigator.gpu.getPreferredCanvasFormat(),
        name==='p3'?'display-p3':'srgb',true);
      const high = matchMedia('(dynamic-range: high)').matches;
      ctx.unconfigure();
      device.destroy();
      return {max,worst,declines,shoulders,lab,peak,hdrDeclines,canvas,high};
    }, {name,values:[...new Float32Array(data.buffer,data.byteOffset,data.length/4)]});
    console.log(name,stats);
    if (stats.hdrDeclines || Math.abs(stats.peak*203-10000)>0.01 || Math.max(...stats.max)>=1e-3 || stats.declines || stats.shoulders!==1 || stats.lab.some(v=>Math.abs(v)>=0.5)) process.exitCode=1;
  }
} finally {
  await browser.close();
  await server.close();
}
