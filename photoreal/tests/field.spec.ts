import {fieldTable} from '../src/photometric/deep-field';
import {hardware} from '../src/graph/hardware';
import {test,expect} from '@playwright/test';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {PHYSICAL_CAMERA_PRESETS,REGISTERED_BANDS,SURVEY_PRESETS} from '../src/photometric/generated/config';
import {computeCameraPixelScaleArcsec} from '../src/photometric/camera-optics';
import {photonBudget} from '../src/photometric/observe/budget';
import {cameraFocalPx} from '../src/rosse-core/camera';
import type {GalaxyViewerApi} from '../src/app/viewer-api';

// The regression measures a finite aperture in the pre-telescope scene.
// Integrate each circularised profile out to the equal-area circle of
// the pixel mask. Total-flux counts overpredict bright extended sources,
// especially in shallow surveys. Include the pixel variance only once.
function apertureFraction(re:number,q:number,n:number,pitch:number) {
  const r=Math.max(2,Math.ceil(.25/pitch));
  let pixels=0;
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)if(i*i+j*j<=r*r)pixels++;
  const fraction=(scale:number)=>{
    const variance=Math.max(.4*pitch*pitch,(re*scale)**2*q+pitch*pitch/12);
    return -Math.expm1(-pixels*pitch*pitch/(2*Math.PI*variance));
  };
  const a=fraction(.68), b=fraction(1.2), c=fraction(.32), d=fraction(2.3), e=fraction(.09);
  if(n>3)return .117*e+.205*c+.181*a+.207*b+.290*d;
  if(n>1.5)return .032*e+.183*c+.271*a+.311*b+.203*d;
  if(n>.8)return .104*c+.386*a+.463*b+.047*d;
  return .572*a+.428*b;
}

type State=Pick<ReturnType<GalaxyViewerApi['getState']>,'camera'|'obs'>;
function depth({camera:c,obs:o}:State, reading:number[]){
  const pitch=206264.806/cameraFocalPx(c);
  const x=c.width*pitch*Math.PI/1296000,y=c.height*pitch*Math.PI/1296000;
  const area=4*Math.atan(x*y/Math.sqrt(1+x*x+y*y))*(180/Math.PI)**2;
  const base=PHYSICAL_CAMERA_PRESETS[c.deviceId as keyof typeof PHYSICAL_CAMERA_PRESETS];
  const focalLengthM=base.presetId==='ideal_space'?206264.806/pitch*base.pixelSizeUm*1e-6:base.focalLengthM;
  const instrument=base.presetId==='ideal_space' && o.exposureProgram==='Auto' ? {...base,qeBands:[.35,.35,.35] as [number,number,number],stackCount:o.stackCount??1}:base;
  const cam=o.exposureProgram?{...instrument,focalLengthM,stackCount:reading[4]!,exposureTimeSec:reading[0]!,
    apertureDiameterM:focalLengthM/reading[1]!}:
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
  // Each cohort's header gives its first vec4, size and sources/deg².
  // Use the same filter-integrated fluxes as cone_field, before blending.
  const table=fieldTable(o.bandIds,o.bandWavelengthsUm);
  const distribution:{flux:number;count:number;re:number}[]=[];
  const wave=o.bandWavelengthsUm[best.i]!;
  for(let row=0;row<12;row+=4){
    const start=4*table[row]!,size=table[row+1]!;
    const count=area*table[row+2]!/size*(o.deepFieldDensity??.35)/.35;
    for(let i=0;i<size;i++){
      const j=start+8*i;
      const fraction=apertureFraction(table[j+3]!,table[j+4]!,table[j+5]!,pitch);
      distribution.push({flux:table[j+best.i]!*fraction,count,re:table[j+3]!*Math.sqrt(table[j+4]!)});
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
  // Compare total model flux with a growth aperture for resolved galaxies.
  // Estimate a circularised half-light radius from the detectable population,
  // without looking at the render. Keep the aperture inside half the mean
  // source spacing in crowded fields. The original 0.25 arcsec is a floor.
  const detectable=distribution.filter(x=>x.flux>=best.flux).sort((a,b)=>a.re-b.re);
  const re=detectable[Math.floor(detectable.length/2)]?.re??0;
  const separation=Math.sqrt(area/Math.max(expected,1))*3600;
  const aperture=Math.max(.25,Math.min(separation/2,2*Math.hypot(re,best.sigma)));
  return {...best,area,pitch,expected,aperture};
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
  await page.goto('/?scenario=spiral',{timeout:120000});
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000});
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  // ALEXA rebinds zoom to a fixed cinema gate. Keep the initial pointing for every telescope.
  const surveys=Object.keys(SURVEY_PRESETS).filter(id=>id!=='alexa65_rgb');
  for(const name of ['default',...surveys,...Object.keys(hardware),'alexa65_rgb']){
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
      // The expected catalogue depth below uses the published integrations.
      if(name!=='default' && name!=='alexa65_rgb') v.setObs({exposureProgram:undefined});
      // Count the extragalactic population only. Milky Way stars have
      // their own switch and are not in the catalogue expectation.
      v.setObs({freezeDetectorNoise:true,enableForegroundStars:false});
      const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      await frame(); await frame();
      await window.__galaxyRenderer!.waitForGpuIdle();
      await frame(); await frame();
      await window.__galaxyRenderer!.waitForGpuIdle();
      const {camera,obs}=v.getState();
      return {state:{camera,obs},reading:await window.__galaxyRenderer!.readExposurePlan()};
    },{name,ids,bands});
    const {state,reading}=await capture().catch(async e=>{
      if(!/Graphics (device changed|unavailable)/.test(String(e))) throw e;
      await page.reload({timeout:120000});
      await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000});
      // The dust field tile bakes in a worker; read dust only once it has landed.
      await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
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
      const r=Math.max(2,Math.ceil(d.aperture/d.pitch)),outer=Math.max(3,Math.ceil(2*d.sigma/d.pitch));
      let linear=0,visible=0;
      for(let i=0;i<n;i++){
        const x=i%width,y=Math.floor(i/width),pad=Math.max(outer,r);
        if(x<pad||x>=width-pad||y<pad||y>=height-pad||diff[i]!<.0005*d.pitch**2||
          !offsets.every(j=>diff[i]!>diff[i+j]!)) continue;
        let flux=0,brightest=true;
        for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)if(a*a+b*b<=r*r){
          const f=diff[i+a*width+b]!;
          if(f>diff[i]!)brightest=false;
          flux+=f;
        }
        if(!brightest||flux<d.flux)continue;
        linear++;
        const ring=offsets.reduce((s,j)=>s+l(i+j*outer),0)/8;
        if(l(i)-ring>=8)visible++;
      }
      // Probe the outer 14% on each side of the launch spiral. The
      // median should stay dark but the sky must retain shot noise.
      let black=0,dark=0,samples=0;
      for(let y=0;y<height;y++)for(let x=0;x<Math.floor(.14*width);x++){
        for(const i of [y*width+x,(y+1)*width-1-x]){
          const value=l(i);
          samples++;
          if(value===0)black++;
          if(value<24)dark++;
        }
      }
      return {linear,visible,black:black/samples,dark:dark/samples};
    },{d,image:png.toString('base64')});
    const row=[name,d.area,state.obs.bandIds[d.i],d.mag.toFixed(2),d.expected.toFixed(1),counts.linear,counts.visible].join(',');
    console.log(row);
    appendFileSync(log,row+'\n');
    if(name==='default'){
      if(!isMobile){
        expect(counts.black).toBeLessThan(.9);
        expect(counts.dark).toBeGreaterThan(.5);
      }
      // The 1.2 ks F555W-equivalent visit must not silently return to
      // grid-dependent collecting area or ultra-deep integration.
      expect(reading[0]).toBeCloseTo(1200,1);
      expect(d.mag).toBeGreaterThan(26.5);
      expect(d.mag).toBeLessThan(28);
      // An ordinary visit must resolve fewer peaks than the full
      // published 23.5–28.5 HDF census in this solid angle.
      expect(counts.linear).toBeLessThan(1313400*d.area);
    }
    expect.soft(counts.linear,name).toBeGreaterThanOrEqual(counts.visible);
    // Keep shallow surveys under test after aperture correction.
    // At five expected sources an empty Poisson field has P < 1%.
    if(d.expected>=5)expect.soft(counts.linear,name).toBeGreaterThan(.3*d.expected);
    if(counts.linear>=10)expect.soft(counts.visible,name).toBeGreaterThan(.25*counts.linear);
    if(counts.linear>0 && counts.linear<10)expect.soft(counts.visible,name).toBeGreaterThan(0);
  }
});
