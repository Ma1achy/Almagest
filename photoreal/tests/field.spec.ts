import {hardware} from '../src/graph/hardware';
import {test,expect} from '@playwright/test';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {PHYSICAL_CAMERA_PRESETS,REGISTERED_BANDS,SURVEY_PRESETS} from '../src/photometric/generated/config';
import {computeCameraPixelScaleArcsec} from '../src/photometric/camera-optics';
import {photonBudget} from '../src/photometric/observe/budget';
import {cameraFocalPx} from '../src/rosse-core/camera';
import type {GalaxyViewerApi} from '../src/app/viewer-api';

type State=Pick<ReturnType<GalaxyViewerApi['getState']>,'camera'|'obs'>;
function depth({camera:c,obs:o}:State, reading:number[]){
  const pitch=206264.806/cameraFocalPx(c);
  const x=c.width*pitch*Math.PI/1296000,y=c.height*pitch*Math.PI/1296000;
  const area=4*Math.atan(x*y/Math.sqrt(1+x*x+y*y))*(180/Math.PI)**2;
  const base=PHYSICAL_CAMERA_PRESETS[c.deviceId as keyof typeof PHYSICAL_CAMERA_PRESETS];
  const cam=o.exposureProgram?{...base,focalLengthM:206264.806/pitch*base.pixelSizeUm*1e-6,exposureTimeSec:reading[0]!,
    apertureDiameterM:206264.806/pitch*base.pixelSizeUm*1e-6/reading[1]!}:
    {...base,stackCount:o.stackCount??base.stackCount};
  const u=new Float32Array(40);
  photonBudget(u,cam,o,c,o.bandWavelengthsUm);
  const pixel=computeCameraPixelScaleArcsec(cam);
  // Gaussian noise-equivalent area, intrinsic sigma 0.12", pixel box variance.
  const limits=o.bandWavelengthsUm.map((wave,i)=>{
    const band=REGISTERED_BANDS.find(b=>b.id===o.bandIds[i] && b.instrument===cam.instrument);
    const fwhm=band?.psfFwhmArcsec??Math.hypot(.212*wave/cam.apertureDiameterM,
      cam.seeingFwhmArcsec*(wave/.55)**-.2);
    const sigma=Math.sqrt(.12**2+(fwhm/2.355)**2+Math.max(pixel,pitch)**2/12);
    const pixels=Math.max(1,4*Math.PI*(sigma/pixel)**2);
    const noise=pixels*cam.stackCount*(u[20+i]!+cam.readNoiseElectrons**2+(['ideal','mcp'].includes(cam.detectorType)?0:cam.gainEPerAdu**2/12));
    const flux=(25+Math.sqrt(625+100*noise))/(2*u[16+i]!*cam.stackCount);
    return {flux,sigma,mag:22.5-2.5*Math.log10(flux),i};
  });
  const best=limits.sort((a,b)=>a.flux-b.flux)[0]!;
  // Integrate the differential HDF-S law through the best filter. Sample
  // both morphologies and the correlated redshift spread of faint_field.
  const distribution:{flux:number;count:number}[]=[];
  const wave=o.bandWavelengthsUm[best.i]!;
  for(let bin=0;bin<210;bin++){
    const m=18+(bin+.5)*.05;
    const density=1313400/21.387211*Math.LN10*.27*10**((m<23.5?.42:.27)*(m-23.5));
    for(let k=0;k<40;k++){
      const u=(k+.5)/40,z=Math.max(.05,.3+.24*(m-23.5)+u);
      const ratio=sed(wave,z,u>.65)/sed(.580926,z,u>.65);
      distribution.push({flux:10**(.4*(22.5-m))*ratio,count:density*area*.05/40});
    }
  }
  // Classical far-IR confusion bound (Dole et al. 2003 §6). A source
  // list selected by detector noise alone includes unresolved blends.
  const capacity=wave>=20 ? area*3600**2/(30*2*Math.PI*best.sigma**2) : Infinity;
  let expected=0;
  for(const sample of distribution.sort((a,b)=>b.flux-a.flux)){
    if(sample.flux<best.flux)break;
    expected+=sample.count;
    if(expected>=capacity){
      best.flux=sample.flux;
      best.mag=22.5-2.5*Math.log10(best.flux);
      break;
    }
  }
  return {...best,area,pitch,expected};
}

// Approximate continuum only, omitting individual lines and Lyman forest.
function sed(wave:number,z:number,late:boolean){
  const l=wave/(1+z);
  const ramp=(a:number,b:number)=>{
    const t=Math.min(1,Math.max(0,(l-a)/(b-a)));
    return t*t*(3-2*t);
  };
  if(l<.09118)return 0;
  if(late)return l<.42?.68+.24*ramp(.14,.38):l<2.5?.78*(.42/l)**.62:.38+.95*ramp(4.5,16);
  if(l<.37)return .22+.34*ramp(.13,.36);
  if(l<1.4)return .62+.46*ramp(.37,.85);
  if(l<4.5)return 1.05*(1.4/l)**1.15;
  return .34+.85*Math.exp(-(((l-8.5)/3.2)**2))+.35*ramp(12,24);
}

test('deep field on each survey',async({page,isMobile},info)=>{
  test.setTimeout(3600000);
  const dir=process.env.FIELD_SHOTS??info.outputPath('fields');
  mkdirSync(dir,{recursive:true});
  const suffix=isMobile?'mobile':'desktop';
  const log=dir+'/'+suffix+(process.env.FIELD_ONLY?'-subset':'')+'.csv';
  writeFileSync(log,'survey,deg2,band,limitAB,expected,linear,visible\n');
  page.on('pageerror',e=>console.log(e.message));
  page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,300))});
  if(!isMobile) await page.setViewportSize({width:800,height:536});
  await page.goto('/',{timeout:120000});
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000});
  for(const name of ['default',...Object.keys(SURVEY_PRESETS),...Object.keys(hardware)]){
    if(process.env.FIELD_ONLY && !process.env.FIELD_ONLY.split(',').includes(name)) continue;
    console.log('Rendering',name);
    const ids=hardware[name as keyof typeof hardware];
    const bands=ids?.map(id=>REGISTERED_BANDS.find(b=>b.id===id)!.effectiveWavelengthUm);
    const capture=()=>page.evaluate(async ({name,ids,bands})=>{
      const v=window.__galaxyViewer!;
      if(ids){
        v.setSurveyPreset('hst_true_halpha');
        v.setObs({surveyPreset:'custom_bands',cameraPreset:name as keyof typeof hardware,
          bandIds:ids as [string,string,string],bandWavelengthsUm:bands as [number,number,number],
          stackCount:undefined,halphaNarrowbandWeight:0});
      }else if(name!=='default') v.setSurveyPreset(name as keyof typeof SURVEY_PRESETS);
      const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      await frame(); await frame();
      await window.__galaxyRenderer!.waitForGpuIdle();
      await frame(); await frame();
      await window.__galaxyRenderer!.waitForGpuIdle();
      const {camera,obs}=v.getState();
      return {state:{camera,obs},reading:await v.readAutoExposureState()};
    },{name,ids,bands});
    const {state,reading}=await capture().catch(async e=>{
      if(!/Graphics (device changed|unavailable)/.test(String(e))) throw e;
      await page.reload({timeout:120000});
      await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000});
      return capture();
    });
    if(name==='default') await page.screenshot({path:dir+'/first-load-'+suffix+'.png',timeout:120000});
    await page.evaluate(()=>window.__galaxyViewer!.setGuiVisible(false));
    const png=await page.screenshot({path:dir+'/'+name+'-'+suffix+'.png',timeout:120000});
    const d=depth(state,reading);
    const counts=await page.evaluate(async({d,image})=>{
      const v=window.__galaxyViewer!;
      const {camera,obs}=v.getState();
      const width=camera.width,height=camera.height,n=width*height;
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d')!;
      const img=new Image(); img.src='data:image/png;base64,'+image; await img.decode();
      ctx.drawImage(img,0,0,width,height);
      const rgba=ctx.getImageData(0,0,width,height).data;
      const l=(i:number)=>.2126*rgba[4*i]!+.7152*rgba[4*i+1]!+.0722*rgba[4*i+2]!;
      const scene=async()=> (await v.renderSceneLinear({width,height,stage:'scene'})).slice(n*d.i,n*(d.i+1));
      const sky=await scene();
      obs.enableDeepField=false;
      const fg=await scene();
      obs.enableDeepField=true;
      const diff=sky.map((f,i)=>f-fg[i]!);
      const offsets=[-width-1,-width,-width+1,-1,1,width-1,width,width+1];
      const r=Math.max(2,Math.ceil(.25/d.pitch)),outer=Math.max(3,Math.ceil(2*d.sigma/d.pitch));
      let linear=0,visible=0;
      for(let i=0;i<n;i++){
        const x=i%width,y=Math.floor(i/width),pad=Math.max(outer,r);
        if(x<pad||x>=width-pad||y<pad||y>=height-pad||diff[i]!<.0005*d.pitch**2||
          !offsets.every(j=>diff[i]!>diff[i+j]!)) continue;
        let flux=0;
        for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)if(a*a+b*b<=r*r)flux+=diff[i+a*width+b]!;
        if(flux<d.flux)continue;
        linear++;
        const ring=offsets.reduce((s,j)=>s+l(i+j*outer),0)/8;
        if(l(i)-ring>=8)visible++;
      }
      return {linear,visible};
    },{d,image:png.toString('base64')});
    const row=[name,d.area,state.obs.bandIds[d.i],d.mag.toFixed(2),d.expected.toFixed(1),counts.linear,counts.visible].join(',');
    console.log(row);
    appendFileSync(log,row+'\n');
    expect.soft(counts.linear,name).toBeGreaterThanOrEqual(counts.visible);
    if(d.expected>=10)expect.soft(counts.linear,name).toBeGreaterThan(.3*d.expected);
    if(counts.linear>=10)expect.soft(counts.visible,name).toBeGreaterThan(.25*counts.linear);
    if(counts.linear>0 && counts.linear<10)expect.soft(counts.visible,name).toBeGreaterThan(0);
  }
});
