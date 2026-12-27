import {expect,test,type Page} from '@playwright/test';
import {drawn,read,set,shown,useDevice} from './interface';

const editMs=(page:Page,obs:object)=>page.evaluate(async obs=>{
  const v=window.__galaxyViewer!;
  // The getter merges live device telemetry into a fresh wrapper. The
  // stage record belongs to the actual display submission.
  const before=v.getState().lastTelemetry?.cpuStages;
  const t0=performance.now();
  v.setObs(obs as never);
  while (v.getState().lastTelemetry?.cpuStages===before) {
    if (performance.now()-t0>30000) throw Error('No display frame for film edit');
    await new Promise(requestAnimationFrame);
  }
  // Presented means the GPU has finished the frame, including any thumbnail queued before it.
  await window.__galaxyRenderer!.waitForGpuIdle();
  return performance.now()-t0;
},obs);
const film=(page:Page)=>page.evaluate(()=>window.__galaxyViewer!.getState().obs.filmDevice);
test('film camera bag swaps parts and keeps a link',async({page})=>{
  test.setTimeout(300000);
  await page.goto('/?scenario=spiral');
  await drawn(page);
  await useDevice(page,'Canon AE-1');
  const swap=(slot:string,not:string)=>page.evaluate(([slot,not])=>{
    const row=window.__interface!.digicam.rows({id:'parts',tab:0,row:0,top:0,slot}).find(r=>!r.lit && !r.text && r.name!==not)!;
    row.run!();
    return row.name;
  },[slot,not]);
  const before=await film(page), stock=await swap('stock',''), lens=await swap('lens','');
  expect(await film(page)).not.toBe(before);
  const names=()=>page.evaluate(()=>[1,2].flatMap(tab=>window.__interface!.digicam.rows({id:'gear',tab,row:0,top:0})).filter(r=>r.id.startsWith('slot-')).map(r=>r.text));
  expect(await names()).toEqual(expect.arrayContaining([stock,lens]));
  await page.keyboard.press('Quote');
  await expect(page).toHaveURL(/#state=/);
  await page.reload();
  await drawn(page);
  expect(await names()).toEqual(expect.arrayContaining([stock,lens]));
});

test('film camera bag settings change the image and survive a permalink',async({page,isMobile})=>{
  test.setTimeout(180000);
  if (isMobile) await page.setViewportSize({width:390,height:844});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const put=(id:string,value:string|number|boolean)=>set(page,id,value);
  // Read a fresh drawable before WebGPU releases it at presentation.
  const image=()=>page.evaluate(async()=>{
    const renderer=window.__galaxyRenderer!;
    await renderer.waitForGpuIdle();
    const {params,camera,obs}=window.__galaxyViewer!.getState();
    const copy=document.createElement('canvas');
    copy.width=96;
    copy.height=64;
    const ctx=copy.getContext('2d')!;
    renderer.render(params,camera,obs,false,false,false,undefined,undefined,true);
    ctx.drawImage(document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!,0,0,96,64);
    return Array.from(ctx.getImageData(0,0,96,64).data);
  });
  const difference=(a:number[],b:number[])=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]!),0)/a.length;
  await page.goto('/?scenario=spiral');
  await drawn(page);
  await useDevice(page,'Polaroid SX-70');
  await expect.poll(()=>film(page)).toBe('instant');
  await page.evaluate(()=>{
    window.__galaxyViewer!.setObs({freezeDetectorNoise:true,detectorFrame:7});
    window.__galaxyViewer!.setCamera({orbitDistance:18});
  });
  // Tracking aligns frames. It cannot extend the SX-70's automatic shutter.
  await expect.poll(()=>page.evaluate(()=>window.__galaxyRenderer!.filmReading),{timeout:30000})
    .toMatch(/f\/8\.0 · 10 s$/);
  const developed=await image();
  await put('filmDevelopmentMin',1);
  const early=await image();
  expect(difference(developed,early)).toBeGreaterThan(1);
  await put('filmTemperatureC',35);
  expect(difference(early,await image())).toBeGreaterThan(1);
  await put('filmDevelopmentMin',45);
  expect(await shown(page,'filmStorageC')).toBe(false);
  await put('filmAgeYears',2);
  await put('filmStorageC',24);
  await put('filmDefect_roller',1.2);
  expect(await shown(page,'filmDust')).toBe(false);
  await put('filmSpread',1.5);
  await put('filmLeakStyle','xray');
  await put('filmLeak',0);
  const sealed=await image();
  await put('filmLeak',4);
  expect(difference(sealed,await image())).toBeGreaterThan(.1);
  await put('filmGrainPerExposure',true);
  await page.keyboard.press('Control+z');
  await expect.poll(()=>read(page,'filmGrainPerExposure')).toBe(false);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(()=>read(page,'filmGrainPerExposure')).toBe(true);
  expect(await shown(page,'filmFrameEdition')).toBe(false);
  await put('filmPresentation','table');
  await put('filmFrameEdition','black');
  if (!isMobile) {
    // Finish the preceding framing and border edits before measuring
    // development. Wait for an idle display, then time the first edit.
    await page.evaluate(async()=>{
      const v=window.__galaxyViewer!;
      const deadline=performance.now()+30000;
      for (let idle=0; idle<3;) {
        if (performance.now()>deadline) throw Error('Film display did not settle');
        const frame=v.getState().lastTelemetry?.cpuStages;
        await new Promise(requestAnimationFrame);
        await window.__galaxyRenderer!.waitForGpuIdle();
        idle=frame && frame===v.getState().lastTelemetry?.cpuStages ? idle+1 : 0;
      }
    });
    const times=[];
    for (const filmDevelopmentMin of [42,43,44,45]) times.push(await editMs(page,{filmDevelopmentMin}));
    console.log('development edit → frame ms',times.map(Math.round));
    expect(times[0]).toBeLessThan(100);
    // The development shortcut must agree with a fresh exposure at the
    // same settings. Both draws use the frozen film frame and grain.
    expect(await page.evaluate(async()=>{
      const r=window.__galaxyRenderer!;
      const {camera,params,obs}=window.__galaxyViewer!.getState();
      const a=await r.readFilmTap();
      r.render(params,camera,obs,false,false,false,undefined,undefined,true);
      const b=await r.readFilmTap();
      return a.data.every((x,i)=>x===b.data[i]);
    })).toBe(true);
  }
  await page.keyboard.press('Quote');
  await expect.poll(()=>page.evaluate(()=>location.hash.length)).toBeGreaterThan(10);
  await page.reload();
  await page.waitForFunction(()=>!!window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:90000});
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs)).toMatchObject({
    filmDevice:'instant',filmDevelopmentMin:45,filmTemperatureC:35,filmAgeYears:2,filmStorageC:24,filmDefects:{roller:1.2},filmSpread:1.5,
    filmLeak:4,filmLeakStyle:'xray',filmGrainPerExposure:true,filmPresentation:'table',filmFrameEdition:'black',
  });
  expect(errors).toEqual([]);
});
