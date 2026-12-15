import {expect,test,type Page} from '@playwright/test';

const editMs=(page:Page,obs:object)=>page.evaluate(async obs=>{
  const v=window.__galaxyViewer!;
  const before=v.getState().lastTelemetry;
  const t0=performance.now();
  v.setObs(obs as never);
  while (v.getState().lastTelemetry===before) await new Promise(requestAnimationFrame);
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
