// Run under Galaxy-JEPA tools.realism_loop.golden.gpu_lock (as in j4-gpu.sh).
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { freePort } from './free-port.mjs';
import { openBrowser } from './soft-browser.mjs';

const server = await createServer({ server: { port: await freePort(), strictPort: true }, envFile: false });
await server.listen();
const browser = await openBrowser(chromium);
try {
  const page = await browser.newPage({ viewport: {width: 512,height: 512} });
  page.on('pageerror', console.error);
  page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
  await page.addInitScript(() => {
    const pop = GPUDevice.prototype.popErrorScope;
    GPUDevice.prototype.popErrorScope = async function() {
      const error = await pop.call(this);
      if (error) console.error(error.message);
      return error;
    };
    const create = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function(descriptor) {
      const shader = create.call(this,descriptor);
      shader.getCompilationInfo().then(info => {
        for (const m of info.messages) if (m.type==='error')
          console.error(m.message, descriptor.code.split('\n')[m.lineNum-1]);
      });
      return shader;
    };
  });
  // Fixture buffers must not be overwritten by an interactive frame.
  const root=server.resolvedUrls.local[0];
  await page.route(root, route=>route.fulfill({contentType:'text/html',body:'<canvas width="512" height="512"></canvas>'}));
  await page.goto(root);
  await page.evaluate(async()=>{
    const {PhotometricGalaxyRenderer}=await import('/src/engine/renderer.ts');
    const renderer=new PhotometricGalaxyRenderer(document.querySelector('canvas'));
    await renderer.init();
    window.__galaxyRenderer=renderer;
  });
  if (!await page.evaluate(()=>window.__galaxyRenderer.ready)) {
    await page.waitForTimeout(3000);
    throw Error(await page.evaluate(()=>document.body.innerText.slice(0,450)));
  }
  const results = await page.evaluate(async () => {
    const { SplatBufferWriter } = await import('/src/makers/galaxy/subsystems/writer.ts');
    const { defaultCamera } = await import('/src/core/camera.ts');
    const { SplatArchetype, SPLAT_RESIDUAL_FLOATS } = await import('/src/generated/abi.ts');
    const { fluctuationGrid } = await import('/src/makers/galaxy/scene/stellar-luminosity.ts');
    const { makeDefaultObs } = await import('/src/session/defaults.ts');
    const { detectorUniforms, idealCamera } = await import('/src/engine/camera/observe/detector.ts');
    const { PHYSICAL_CAMERA_PRESETS } = await import('/src/engine/config/physical-cameras.gen.ts');
    const { PRESETS } = await import('/src/makers/galaxy/galaxy-presets.ts');
    const { SURVEY_PRESETS } = await import('/src/makers/galaxy/survey-presets.gen.ts');
    const { skyAndLensingShaderCode } = await import('/src/engine/light/sky/sky-and-lensing-shader.ts');
    const size=512, n=size**2;
    function stats(a,b=a,lag=1) {
      const mean=a.reduce((s,x)=>s+x,0)/n;
      const v=a.reduce((s,x)=>s+(x-mean)**2,0)/n;
      const cov=a.reduce((s,x,i)=>s+(x-mean)*(b[(i+lag)%n]-mean),0)/n;
      return {mean,sd:Math.sqrt(v),rho:cov/v};
    }
    // A broad, thin Gaussian is locally a uniform stellar sheet. Divide by
    // the analytic expectation per pixel to remove its small radial gradient.
    const stellar=[];
    let motion, subpixelRms, splitRms;
    const lum=50000000, age=10, focal=1e8;
    const writer=new SplatBufferWriter(1);
    writer.emit({x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:1,u0:age,u1:0,dustOrNeb:0,
      microDetail:0,clsId:0,component:1,tauV0:0,seedId:719,sx:1,sy:1,sz:.01,
      lum1e6Lsun:lum,archetype:SplatArchetype.DIFFUSE_STELLAR});
    for (const distanceMpc of [.1,25,50,100]) {
      const d=distanceMpc*1000;
      const camera={...defaultCamera(size,size),inclDeg:0,azDeg:0,paDeg:0,
        sensorShortMm:10,focalLength_mm:focal*10/size,orbitDistance:d};
      const obs={...makeDefaultObs(),redshiftZ:0,distanceMpc,enableDust:false,presentMode:2};
      const read=rasterMode=>window.__galaxyRenderer.renderFixtureLinearReadback({
        numSplats:1,splatsBytes:new Uint8Array(writer.buf.buffer),
        residualsBytes:new Uint8Array(SPLAT_RESIDUAL_FLOATS*4),camera,obs,rasterMode});
      const mean=await read('physical'),field=await read('stellar');
      if (distanceMpc===.1) {
        // A nearby sheet is resolved. No random single-pixel peaks.
        if (!field.every((v,i)=>v===mean[i])) throw Error('Sparse stellar speckle');
        continue;
      }
      if (distanceMpc===25) {
        // Each of eight overlapping sheets has fewer than 30 effective
        // stars per pixel. Their sum must retain the unsplit SBF signal.
        const split=new SplatBufferWriter(8);
        for(let i=0;i<8;i++) split.emit({
          x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:1,u0:age,u1:0,dustOrNeb:0,
          microDetail:0,clsId:0,component:1,tauV0:0,seedId:719+i,sx:1,sy:1,sz:.01,
          lum1e6Lsun:lum/8,archetype:SplatArchetype.DIFFUSE_STELLAR});
        const parts=await window.__galaxyRenderer.renderFixtureLinearReadback({
          numSplats:8,splatsBytes:new Uint8Array(split.buf.buffer),
          residualsBytes:new Uint8Array(8*SPLAT_RESIDUAL_FLOATS*4),camera,obs,rasterMode:'stellar'});
        let delta=0,power=0;
        for(let i=0;i<n;i++) {
          delta+=(parts[i]-field[i])**2;
          power+=(field[i]-mean[i])**2;
        }
        splitRms=Math.sqrt(delta/power);
      }
      if (distanceMpc===50) {
        // A tiny pan should change the continuous field by a small fraction
        // of its intrinsic RMS, including rays crossing a lattice boundary.
        camera.panGal=[.01*d/focal,0,0];
        const shifted=await read('stellar');
        let delta=0, power=0;
        for (let i=0;i<n;i++) {
          delta+=(shifted[i]-field[i])**2;
          power+=(field[i]-mean[i])**2;
        }
        subpixelRms=Math.sqrt(delta/power);
        camera.panGal=[4*d/focal,0,0];
        const moved=await read('stellar');
        let same=0,total=0;
        for (let i=0;i<n;i++) {
          if (i%size>=size-4) continue;
          total++;
          if (Math.abs(moved[i]-field[i+4]) < 1e-4*mean[i+4]) same++;
        }
        motion=same/total;
      }
      const lbar=fluctuationGrid(age,3,20);
      const count=lum*(d/focal)**2/(2*Math.PI*lbar);
      const relative=Float64Array.from({length:n},(_,i)=>{
        const r2=(i%size-255.5)**2+(Math.floor(i/size)-255.5)**2;
        return (field[i]/mean[i]-1)*Math.exp(-.25*r2*(d/focal)**2);
      });
      const {sd,rho,mean:offset}=stats(relative);
      stellar.push({far:stats(relative,relative,4).rho,distanceMpc,count,lbar,sd,rho,offset,varianceRatio:sd**2*count});
    }
    // Use the actual display shader, with a flat optical buffer at native
    // pitch so that interpolation cannot colour the white-noise spectrum.
    const device=await (await navigator.gpu.requestAdapter()).requestDevice();
    const code=skyAndLensingShaderCode()+`
      @group(0) @binding(4) var<storage,read_write> result:array<f32>;
      @compute @workgroup_size(8,8)
      fn probe(@builtin(global_invocation_id) id:vec3u) {
        result[id.y*512u+id.x]=detector_image(vec2f(id.xy)+0.5,optical_at(vec2f(id.xy)+0.5)).y;
      }`;
    const pipe=await device.createComputePipelineAsync({layout:'auto',compute:{module:device.createShaderModule({code}),entryPoint:'probe'}});
    const U=GPUBufferUsage;
    function buffer(bytes,usage) {
      return device.createBuffer({size:bytes,usage:usage|U.COPY_DST});
    }
    const blocks={0:buffer(256,U.UNIFORM),1:buffer(128,U.UNIFORM),4:buffer(4*n,U.STORAGE|U.COPY_SRC),
      12:buffer(16*n,U.STORAGE),14:buffer(16,U.STORAGE),15:buffer(176,U.UNIFORM)};
    const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:
      Object.entries(blocks).map(([binding,buffer])=>({binding:+binding,resource:{buffer}}))});
    const out=buffer(4*n,U.MAP_READ);
    device.queue.writeBuffer(blocks[0],24*4,Float32Array.of(size,size));
    const detector=[];
    for (const preset of ['ideal_space','hst_acs','sdss_2p5m']) {
      const obs=makeDefaultObs(),base=PHYSICAL_CAMERA_PRESETS[preset];
      const cam=preset==='ideal_space'?idealCamera(base,obs,1):base;
      if (preset==='sdss_2p5m') {
        const survey=SURVEY_PRESETS.sdss_gri;
        Object.assign(obs,{viewSurveyMode:'sdss',surveyPreset:'sdss_gri',bandIds:survey.bandIds,bandWavelengthsUm:survey.wavelengthsUm});
      }
      const co=new Float32Array(44);
      detectorUniforms(co,cam,obs,defaultCamera(size,size),PRESETS.spiral,obs.bandWavelengthsUm,0);
      co[24]=co[25]=1;
      async function sample(frame) {
        new Uint32Array(co.buffer)[32]=frame;
        device.queue.writeBuffer(blocks[15],0,co);
        const enc=device.createCommandEncoder(), pass=enc.beginComputePass();
        pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.dispatchWorkgroups(64,64);pass.end();
        enc.copyBufferToBuffer(blocks[4],0,out,0,n*4);
        device.queue.submit([enc.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const a=new Float32Array(out.getMappedRange().slice(0));
        out.unmap();return a;
      }
      for (const flux of (preset==='ideal_space'?[.04]:[.001,.1])) {
        device.queue.writeBuffer(blocks[12],0,new Float32Array(4*n).fill(flux));
        const a=await sample(7),b=await sample(8),frozen=await sample(8);
        const {mean,sd,rho}=stats(a);
        const signal=co[17]*flux;
        const predicted=signal*Math.sqrt(co[27]/(signal+co[21]+co[23]**2+co[26]**2/12));
        detector.push({preset,flux,signal,background:co[21],seconds:cam.exposureTimeSec,stack:co[27],
          predicted,measured:flux/sd,mean,rho,temporal:stats(a,b,0).rho,frozen:b.every((x,i)=>x===frozen[i])});
      }
    }
    device.destroy();
    return {stellar,detector,motion,subpixelRms,splitRms};
  });
  console.log(results);
  writeFileSync(process.argv[2]+'/statistics.json',JSON.stringify(results,null,2));
  assert(results.splitRms<.02);
  assert(results.motion>.99);
  assert(results.subpixelRms<.04);
  for (const s of results.stellar) {
    assert(Math.abs(s.varianceRatio-1)<.1 && s.rho>0 && Math.abs(s.far)<.01);
    assert(Math.abs(s.sd*s.distanceMpc/(results.stellar[0].sd*25)-1)<.05);
  }
  for (const s of results.detector) {
    if (s.preset==='ideal_space') assert(s.measured>900);
    assert(Math.abs(s.measured/s.predicted-1)<.02 && s.frozen);
    assert(Math.max(Math.abs(s.rho),Math.abs(s.temporal))<.01);
  }
} finally {
  await browser.close();
  await server.close();
}
