// node tools/noise-view.mjs OUTPUT_DIR [label] (Chrome with Metal WebGPU)
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from './free-port.mjs';

const [, , folder, label = 'after'] = process.argv;
mkdirSync(folder, {recursive:true});
const server = await createServer({server:{port: await freePort(), strictPort: true}, envFile:false});
await server.listen();
const browser = await chromium.launch({channel:'chrome', args:[
  '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist',
]});
try {
  for (const mobile of [false,true]) {
    const name = (mobile ? 'mobile-' : 'desktop-') + label;
    const page = await browser.newPage({
      viewport: mobile ? {width:390,height:600} : {width:768,height:512},
      deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile,
    });
    // Exercise tier 2 without optional WebGPU features on the real Metal GPU.
    if (mobile) await page.addInitScript(() => {
      Object.defineProperty(GPUSupportedLimits.prototype,'maxStorageBufferBindingSize',{get:()=>48<<20});
      Object.defineProperty(GPUAdapter.prototype,'features',{get:()=>new Set()});
    });
    page.on('pageerror',console.error);
    await page.goto(server.resolvedUrls.local[0]+'?scenario=spiral');
    await page.waitForFunction(()=>window.__galaxyViewer && window.__galaxyRenderer?.ready);
    await page.addStyleTag({content:'.status-notice { display:none }'});
    await page.evaluate(()=>{
      const v = window.__galaxyViewer;
      v.setPreset('spiral');
      v.setGuiVisible(false);
      v.setObs({cameraPreset:'ideal_space',viewSurveyMode:'mode_a'});
      v.setCamera({mode:'fly',flyPos:[.65,0,.025],flyQuat:[0,Math.sin(.68),0,Math.cos(.68)],fovYDeg:55});
    });
    for (const repeat of [false,true]) {
      const state = await page.evaluate(async frames=>{
        const r = window.__galaxyRenderer;
        for (let i=0;i<frames;i++) {
          await new Promise(requestAnimationFrame);
          await r.waitForGpuIdle();
        }
        const {camera,obs,params} = window.__galaxyViewer.getState();
        const {width,height} = document.querySelector('#galaxy-canvas');
        return {camera,obs,seed:params.seed,width,height,dpr:devicePixelRatio,tier:r.gpu.lease.tier};
      }, repeat ? 8 : 48);
      const path = folder+'/'+name+(repeat?'-repeat':'');
      const png = await page.locator('#galaxy-canvas').screenshot({path:path+'.png'});
      // Compare each channel to the four neighbours one render pixel away.
      const stats = await page.evaluate(async ({url,width})=>{
        const bitmap = await createImageBitmap(await (await fetch(url)).blob());
        const {width:w,height:h} = bitmap;
        const ctx = new OffscreenCanvas(w,h).getContext('2d');
        ctx.drawImage(bitmap,0,0);
        const a = ctx.getImageData(0,0,w,h).data;
        const r = Math.round(w/width);
        let power=0, peaks=0, sum=0, n=0;
        for (let y=r;y<h-r;y++) for (let x=r;x<w-r;x++) {
          let peak=0;
          for (let b=0;b<3;b++) {
            const i=4*(y*w+x)+b;
            const d=a[i]-(a[i-4*r]+a[i+4*r]+a[i-4*w*r]+a[i+4*w*r])/4;
            peak=Math.max(peak,d);
            power+=d*d;
            sum+=a[i];
          }
          peaks+=Number(peak>80);
          n++;
        }
        return {power:power/(3*n),peaks:peaks/n,mean:sum/(3*n)};
      },{url:'data:image/png;base64,'+png.toString('base64'),width:state.width});
      console.log(path,state.width,state.height,state.tier,stats);
      writeFileSync(path+'.json',JSON.stringify({...state,stats},null,2));
      assert.equal(state.tier,mobile?2:0);
      assert.equal(state.camera.mode,'fly');
      if (label !== 'before') {
        assert(stats.mean>15 && stats.power<100 && stats.peaks<.005);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
