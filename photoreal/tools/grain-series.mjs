// Run under Galaxy-JEPA tools.realism_loop.golden.gpu_lock (as in j4-gpu.sh).
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { freePort } from './free-port.mjs';

const server = await createServer({ server: { port: await freePort(), strictPort: true }, envFile: false });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist',
] });
try {
  const page = await browser.newPage({ viewport: {width: 512,height: 512} });
  page.on('pageerror', console.error);
  page.on('console', m => { if (m.type() === 'error' || m.type()==='log') console.error(m.text()); });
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
  await page.goto(server.resolvedUrls.local[0]+'?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyRenderer);
  if (!await page.evaluate(()=>window.__galaxyRenderer.ready)) {
    await page.waitForTimeout(3000);
    throw Error(await page.evaluate(()=>document.body.innerText.slice(0,450)));
  }
  const folder = process.argv[2];
  await page.addStyleTag({content:'.status-notice { display:none }'});
  const states = {};
  await page.waitForFunction(() => window.__galaxyViewer);
  await page.evaluate(() => {
    const v = window.__galaxyViewer;
    v.setPreset('spiral');
    v.setGuiVisible(false);
    v.setObs({cameraPreset:'hst_acs',viewSurveyMode:'mode_a',freezeDetectorNoise:true,autoExposure:false,
      enableDeepField:false,enableForegroundStars:false,cirrusStrength:0,redshiftZ:0,distanceMpc:100});
    v.setCamera({zoom:1.05,baseScale256:75.9375,inclDeg:22,azDeg:18,paDeg:0,panGal:[0,0,0]});
  });
  async function shot(name, obs={}, camera={}) {
    states[name] = await page.evaluate(async ([obs,camera])=>{
      const v = window.__galaxyViewer;
      v.setObs(obs);
      v.setCamera(camera);
      for (let i=0;i<12;i++) {
        await new Promise(requestAnimationFrame);
        const renderer=window.__galaxyRenderer;
        if (renderer.ready) {
          await renderer.waitForGpuIdle().catch(()=>{});
        } else i=-1;
        if (renderer.gpu.phase==='failed') throw Error('Device recovery failed');
      }
      const status=document.querySelector('#status-banner')?.textContent;
      if (status) console.log(status);
      const s=v.getState();
      return {camera:s.camera,obs:s.obs,seed:s.params.seed};
    },[obs,camera]);
    await page.locator('#galaxy-canvas').screenshot({path:folder+'/'+name+'.png'});
    console.log(name,states[name].camera.orbitDistance);
  }
  for (const distanceMpc of [50,100,200]) await shot('distance-'+distanceMpc,{distanceMpc});
  for (const inclDeg of [0,45,82]) await shot('incl-'+inclDeg,{distanceMpc:100},{inclDeg});
  await shot('short',{exposureTimeSec:2,stackCount:1},{inclDeg:22});
  await shot('long',{exposureTimeSec:500,stackCount:4});
  await shot('live-a',{freezeDetectorNoise:false});
  await shot('live-b');
  await shot('hold-a',{freezeDetectorNoise:true});
  await shot('hold-b');
  await shot('outside',{observerLocation:'in_situ'},{mode:'fly',flyPos:[.65,0,3],flyQuat:[0,0,0,1],fovYDeg:55});
  await shot('inside',{}, {flyPos:[.65,0,.005]});
  writeFileSync(folder+'/series.json',JSON.stringify(states,null,2));
} finally {
  await browser.close();
  await server.close();
}
