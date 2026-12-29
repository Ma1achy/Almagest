import {expect,test,type Page} from '@playwright/test';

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
test('film camera bag swaps stages, searches, explains and round-trips',async({page,isMobile:mobile})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const shot=async(name:string)=>{
    if (process.env.FILM_SHOTS) await page.screenshot({path:process.env.FILM_SHOTS+'/'+name+(mobile?'-iphone-webkit':'-desktop')+'.png'});
  };
  const tap=async(locator:ReturnType<Page['locator']>)=>mobile ? locator.tap() : locator.click();
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  await page.evaluate(()=>window.__galaxyViewer!.setObs({freezeDetectorNoise:true,detectorFrame:7}));
  await tap(page.getByRole('button',{name:'Observe',exact:true}));
  await tap(page.getByRole('button',{name:'Browse library',exact:true}));
  await tap(page.locator('.og-table button').filter({hasText:'Canon AE-1 · Portra 400'}).first());
  await page.evaluate(()=>window.__galaxyViewer!.setCamera({orbitDistance:18}));
  const chain=page.locator('.body-camera .fb-chain');
  await expect(chain.locator('button')).toHaveCount(4);
  await expect(chain).toContainText('Kodak Portra 400');
  await shot('chain');

  // Swap one stage: the film, found by search.
  await tap(chain.getByRole('button',{name:/^Film · /}));
  const bag=page.locator('dialog.film-bag');
  await expect(bag).toBeVisible();
  await expect(bag.locator('.fb-preview[src]').first()).toBeVisible({timeout:60000});
  await shot('bag-film');
  const search=bag.getByRole('searchbox',{name:'Search the camera bag'});
  await search.fill('velvia 50');
  await expect(bag.locator('.fb-row').first()).toContainText('Velvia 50');
  await search.press('Enter');
  await expect.poll(()=>film(page)).toBe('velvia_50');
  // Fuzzy facets: ISO, maker, type, balance and focal length.
  for (const [query,first] of [['iso 800 tungsten','CineStill 800T'],['ilford 3200','Ilford Delta 3200'],
    ['instant bw','SX-70 B&W'],['1000mm','1000 mm ƒ/10 telescope · T-ring'],['portr 160','Portra 160']] as const) {
    await search.fill(query);
    await expect(bag.locator('.fb-row b').first(),query).toHaveText(first);
  }
  await search.fill('');

  // Swap the lens, giving a composed rig compiled from the same stages.
  await tap(bag.getByRole('tab',{name:'Lens'}));
  await tap(bag.locator('.fb-row').filter({hasText:'1000 mm ƒ/10 telescope'}));
  await expect.poll(()=>film(page)).toBe('rig:prime1000.ae1.velvia_50.scan');
  await expect(bag.locator('.fb-chainbar')).toContainText('1000 mm');

  // An incompatible choice explains itself and offers the nearest rig.
  await tap(bag.getByRole('tab',{name:'Film'}));
  await search.fill('sx-70 colour');
  await tap(bag.locator('.fb-row.blocked').filter({hasText:'Polaroid SX-70 colour'}));
  await expect(bag.locator('.fb-issue').first()).toContainText('needs an instant camera');
  expect(await film(page)).toBe('rig:prime1000.ae1.velvia_50.scan');
  await shot('bag-incompatible');
  await tap(bag.getByRole('button',{name:/^Use nearest · /}));
  await expect.poll(()=>film(page)).toBe('instant');

  // Preset, then swap, then a permalink round trip.
  await search.fill('');
  await tap(bag.getByRole('tab',{name:'Presets'}));
  await tap(bag.locator('.fb-row').filter({hasText:'IMAX 15/70 (Vision3 500T)'}));
  await expect.poll(()=>film(page)).toBe('imax_500t_50');
  await tap(bag.getByRole('tab',{name:'Lens'}));
  await tap(bag.locator('.fb-row').filter({hasText:'Planar 80 mm'}));
  await expect.poll(()=>film(page)).toBe('imax_500t_80');
  await tap(bag.getByRole('tab',{name:'Film'}));
  await tap(bag.locator('.fb-row').filter({hasText:'Vision3 200T'}));
  await expect.poll(()=>film(page)).toBe('rig:imax80.imax65.vision3_200t_remjet.scan');
  await tap(bag.getByRole('tab',{name:'Film'}));
  await tap(bag.getByRole('button',{name:'Compare',exact:true}));
  for (const name of ['Vision3 50D','Vision3 500T','Double-X'])
    await tap(bag.locator('.fb-row').filter({hasText:name}).first());
  await expect(bag.locator('.fb-compare img[src]')).toHaveCount(3,{timeout:90000});
  await shot('bag-compare');

  // The viewer keeps its edit latency while previews run. Compare the same
  // exposure edit with the bag closed and with a thumbnail in flight.
  if (!mobile) {
    await tap(bag.getByRole('button',{name:'Done comparing',exact:true}));
    const stats=()=>page.evaluate(()=>({...(globalThis as unknown as {__filmPreviews:{renders:number;totalMs:number;maxMs:number}}).__filmPreviews}));
    console.log('previews so far',JSON.stringify(await stats()));
    await tap(bag.getByRole('button',{name:'Done',exact:true}));
    const closed:number[]=[];
    for (const crop of [1.1,1,1.1,1]) closed.push(await editMs(page,{filmCrop:crop}));
    await tap(page.locator('.body-camera .fb-chain').getByRole('button',{name:/^Film · /}));
    await search.fill('ilford');
    const busy:number[]=[];
    for (const crop of [1.1,1,1.1,1]) {
      const before=(await stats()).renders;
      // Wait for a thumbnail to start, then edit at once.
      await page.waitForFunction(n=>(globalThis as unknown as {__filmPreviews:{renders:number}}).__filmPreviews.renders>n,before,{timeout:30000});
      busy.push(await editMs(page,{filmCrop:crop}));
    }
    const median=(v:number[])=>[...v].sort((a,b)=>a-b)[v.length>>1]!;
    console.log('edit → frame ms, bag closed',closed.map(Math.round),'previews running',busy.map(Math.round),JSON.stringify(await stats()));
    expect(median(busy)).toBeLessThan(Math.max(100,1.5*median(closed)));
    await search.fill('');
  }
  const rig=await film(page);
  await tap(bag.getByRole('button',{name:'Done',exact:true}));
  await expect(bag).toHaveCount(0);
  await page.evaluate(()=>document.querySelector<HTMLButtonElement>('#copyLink')!.click());
  await expect.poll(()=>page.evaluate(()=>location.hash.length)).toBeGreaterThan(10);
  await page.reload();
  await page.waitForFunction(()=>!!window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:90000});
  expect(await film(page)).toBe(rig);
  await tap(page.getByRole('button',{name:'Observe',exact:true}));
  await expect(page.locator('.body-camera .fb-chain')).toContainText(/Vision3|Double-X|Kodak/);
  await shot('reloaded');

  expect(errors).toEqual([]);
});

test('film camera bag settings change the image and survive a permalink',async({page,isMobile})=>{
  test.setTimeout(180000);
  if (isMobile) await page.setViewportSize({width:390,height:844});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const tap=async(locator:ReturnType<Page['locator']>)=>isMobile ? locator.tap() : locator.click();
  const stage=(name:string)=>tap(page.locator('.og-strip').getByRole('button',{name,exact:true}));
  const field=(id:string)=>page.locator('#field-'+id);
  const set=async(id:string,value:number)=>{
    const input=page.locator(`[data-control="${id}"] input[type=number]`);
    await input.fill(String(value));
    await input.press('Enter');
  };
  const shot=async(name:string)=>{
    if (!process.env.FILM_SHOTS) return;
    await page.locator('.panel-scroll').evaluate(panel=>panel.scrollTop=panel.scrollHeight);
    await page.screenshot({scale:'css',path:process.env.FILM_SHOTS+'/'+name+(isMobile?'-iphone-webkit':'-desktop')+'.png'});
  };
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
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  await tap(page.getByRole('button',{name:'Observe',exact:true}));
  await tap(page.getByRole('button',{name:'Browse library',exact:true}));
  await tap(page.locator('.og-table button').filter({hasText:'Polaroid SX-70'}).first());
  await expect.poll(()=>film(page)).toBe('instant');
  await page.evaluate(()=>{
    window.__galaxyViewer!.setObs({freezeDetectorNoise:true,detectorFrame:7});
    window.__galaxyViewer!.setCamera({orbitDistance:18});
  });
  // Tracking aligns frames. It cannot extend the SX-70's automatic shutter.
  await expect.poll(()=>page.evaluate(()=>window.__galaxyRenderer!.filmReading),{timeout:30000})
    .toMatch(/f\/8\.0 · 10 s$/);
  await stage('Process');
  const developed=await image();
  await set('filmDevelopmentMin',1);
  const early=await image();
  expect(difference(developed,early)).toBeGreaterThan(1);
  await set('filmTemperatureC',35);
  expect(difference(early,await image())).toBeGreaterThan(1);
  await set('filmDevelopmentMin',45);
  await expect(field('filmStorageC')).toBeHidden();
  await set('filmAgeYears',2);
  await set('filmStorageC',24);
  await set('filmDefect_roller',1.2);
  await expect(field('filmDust')).toBeHidden();
  await set('filmSpread',1.5);
  await shot('development');
  await stage('Medium');
  await field('filmLeakStyle').selectOption('xray');
  await set('filmLeak',0);
  const sealed=await image();
  await set('filmLeak',4);
  expect(difference(sealed,await image())).toBeGreaterThan(.1);
  await tap(field('filmGrainPerExposure'));
  await page.keyboard.press('Control+z');
  await expect(field('filmGrainPerExposure')).not.toBeChecked();
  await page.keyboard.press('Control+Shift+z');
  await expect(field('filmGrainPerExposure')).toBeChecked();
  await shot('leaks');
  await stage('Display');
  await expect(field('filmFrameEdition')).toBeHidden();
  await field('filmPresentation').selectOption('table');
  await field('filmFrameEdition').selectOption('black');
  await shot('print');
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
  await page.evaluate(()=>document.querySelector<HTMLButtonElement>('#copyLink')!.click());
  await expect.poll(()=>page.evaluate(()=>location.hash.length)).toBeGreaterThan(10);
  await page.reload();
  await page.waitForFunction(()=>!!window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:90000});
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs)).toMatchObject({
    filmDevice:'instant',filmDevelopmentMin:45,filmTemperatureC:35,filmAgeYears:2,filmStorageC:24,filmDefects:{roller:1.2},filmSpread:1.5,
    filmLeak:4,filmLeakStyle:'xray',filmGrainPerExposure:true,filmPresentation:'table',filmFrameEdition:'black',
  });
  expect(errors).toEqual([]);
});
