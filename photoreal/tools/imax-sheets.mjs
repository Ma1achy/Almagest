// Run from photoreal under the shared GPU lock. Capture the production
// canvas at each gate's aspect ratio, without resizing the crop samples.
import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import { freePort } from './free-port.mjs';

const out=process.argv[2];
const server=await createServer({server:{host:'127.0.0.1',port: await freePort(), strictPort: true,hmr:false}});
await server.listen();
let browser;
try {
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--use-angle=metal','--ignore-gpu-blocklist']});
  const page=await browser.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror',console.error);
  page.on('console',m=>{if(m.type()==='error') console.error(m.text().slice(0,500));});
  await page.goto(server.resolvedUrls.local[0]+'headless.html?scenario=spiral',{timeout:180000});
  await page.waitForFunction(()=>window.__galaxySession);
  const frames=[];
  for(const [id,aspect,label] of [
    ['imax_500t_50',70.41/52.63,'15/70   ·   500T'],
    ['vision3_500t_remjet',1.5,'35 mm   ·   500T'],
    [null,54.12/25.58,'ALEXA 65   ·   A3X'],
    ['imax_250d_50',70.41/52.63,'15/70   ·   250D'],
    ['imax_50d_50',70.41/52.63,'15/70   ·   50D'],
    ['imax_doublex_50',70.41/52.63,'15/70   ·   Double-X'],
  ]) {
    const width=1200,height=Math.round(width/aspect);
    await page.setViewportSize({width,height});
    const description=await page.evaluate(async({id,width,height})=>{
      const s=window.__galaxySession;
      if(s.backend!=='webgpu') throw Error(s.backend);
      const {trackedSeconds}=await import('/src/photometric/film/device.ts');
      const seconds=id==='vision3_500t_remjet'?920:id?trackedSeconds(id):30;
      s.setCamera({width,height,inclDeg:28,azDeg:18,panGal:[0,0,0],orbitDistance:14});
      s.setInstrument({surveyPreset:id?'hst_true_halpha':'alexa65_rgb',obs:{
        viewSurveyMode:'mode_a',filmDevice:id??undefined,filmTracking:true,filmAutomatic:false,
        filmSeconds:seconds,filmAperture:2.8,filmCrop:1,filmSkyMag:23.5,
        exposureTimeSec:30,stackCount:32,presentMode:1,autoExposure:false,
        enableDeepField:false,enableForegroundStars:false,freezeDetectorNoise:true,detectorFrame:714,
      }});
      for(let i=0;i<9;i++) await new Promise(requestAnimationFrame);
      return id?seconds+' s':'32 × 30 s';
    },{id,width,height});
    const name=id??'alexa65';
    console.log(name,description);
    const png=await page.locator('#galaxy-canvas').screenshot({path:join(out,name+'.png')});
    frames.push({label,description,url:'data:image/png;base64,'+png.toString('base64')});
  }
  for(const crop of [false,true]){
    const png=await page.evaluate(async({frames,crop})=>{
      const c=document.createElement('canvas');
      c.width=1656;c.height=1050;
      const ctx=c.getContext('2d');
      ctx.fillStyle='#10171e';ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle='#fafafa';ctx.font='bold 28px Helvetica';
      ctx.fillText(crop?'Tracked spiral    /    100% centre crops':'Tracked spiral    /    Full camera gates',30,46);
      ctx.fillStyle='#a7bdce';ctx.font='18px Helvetica';
      ctx.fillText('50 mm    ·    ƒ/2.8    ·    1,200 px render width    ·    estimated long exposures',30,78);
      for(const [i,{label,description,url}] of frames.entries()){
        const img=new Image();img.src=url;await img.decode();
        const x=30+538*(i%3),y=116+463*Math.floor(i/3);
        ctx.fillStyle='#87d6d3';ctx.font='bold 21px Helvetica';ctx.fillText(label,x,y+18);
        ctx.fillStyle='#b1c4d3';ctx.font='18px Helvetica';ctx.fillText(description,x+388,y+18);
        const h=crop?384:Math.round(520*img.height/img.width);
        if(crop) ctx.drawImage(img,340,Math.floor((img.height-h)/2),520,h,x,y+36,520,h);
        else ctx.drawImage(img,x,y+36,520,h);
      }
      return c.toDataURL();
    },{frames,crop});
    writeFileSync(join(out,crop?'crops.png':'gates.png'),Buffer.from(png.split(',')[1],'base64'));
  }
} finally {
  await browser?.close();
  await server.close();
}
