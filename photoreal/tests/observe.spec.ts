import {expect,test} from '@playwright/test';

test('switch devices, inspect, edit, wire and reopen a link',async({page,isMobile:mobile})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (['warning','error'].includes(m.type())) console.log(m.text().slice(0,300));});
  const shot=async(name:string)=>{
    if (process.env.OBS_SHOTS) await page.screenshot({path:process.env.OBS_SHOTS+'/'+name+(mobile?'-mobile':'')+'.png'});
  };
  const click=async(name:string)=>{
    const b=page.getByRole('button',{name,exact:true});
    if (mobile) await b.tap(); else await b.click();
  };
  await page.goto('/');
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  await page.evaluate(()=>window.__galaxyViewer!.setObs({freezeDetectorNoise:true}));
  await click('Observe');
  const fields=page.locator('#gui-dock .field:visible');
  const ids=()=>fields.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-control')));
  expect(await ids()).toEqual(['exposureTimeSec','stackCount','freezeDetectorNoise']);
  await expect(page.locator('.body-camera')).not.toContainText('ISO');
  for (const [stage,expected] of Object.entries({
    Optics:['apertureDiameterM'], Filters:['bandR','bandG','bandB'],
    Medium:['fullWellElectrons','readNoiseElectrons'], Process:['halphaNarrowbandWeight'],
  })) {
    await click(stage);
    expect(await ids()).toEqual(expected);
    if (stage==='Optics') await expect(page.locator('#field-apertureDiameterM')).toBeDisabled();
  }
  await click('Display');
  expect(await ids()).toContain('presentMode');
  await click('Browse library');
  await shot('library');
  await expect(page.locator('.og-table').getByText('Cinematic',{exact:true})).toBeVisible();
  await page.locator('.og-table button').filter({hasText:'SDSS'}).first().click();
  await expect(page.locator('.body-camera strong')).toHaveText('SDSS');
  await click('Browse library');
  await page.locator('.og-table button').filter({hasText:'Hubble'}).first().click();
  await page.evaluate(()=>window.__galaxyRenderer!.waitForGpuIdle());
  await shot('body');
  await click('Open graph ↗');
  const dialog=page.locator('dialog.observe');
  const loaded=()=>expect(dialog.locator('.og-card img[src]')).toHaveCount(8,{timeout:90000});
  await loaded();
  await shot('hubble');
  await click('Edit graph');
  const seconds=dialog.locator('#field-graph-exposureTimeSec').locator('..').locator('input[type=number]');
  await seconds.fill('1000');
  await seconds.press('Enter');
  await click('Scene output Radiance');
  await click('Medium input Dose');
  await expect(dialog.locator('.og-foot')).toContainText('Expected Dose');
  await click('Optics input Radiance');
  await expect(dialog.locator('.og-foot')).toContainText('Connected');
  await shot('custom');
  await click('Share');
  await page.reload();
  await page.waitForFunction(()=>!!window.__galaxyViewer);
  await click('Observe');
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs)).toMatchObject({exposureTimeSec:1000,directRadiance:true});
  await click('Browse library');
  await page.locator('.og-table button').filter({hasText:'CineStill'}).first().click();
  // Bring the subject into the wide field of the 50 mm lens.
  await page.evaluate(()=>window.__galaxyViewer!.setCamera({orbitDistance:18}));
  await click('Medium');
  expect(await ids()).toEqual([]);
  await expect(page.locator('.body-camera')).toContainText('ISO 800');
  await click('Open graph ↗');
  await loaded();
  await shot('cinestill');
  await click('Camera');
  await click('Av');
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs.filmProgram)).toBe('Av');
  await click('Exposure');
  expect(await ids()).toContain('filmMeter');
  expect(await ids()).not.toContain('filmSeconds');
  await click('Optics');
  expect(await ids()).toContain('filmAperture');
  await click('Browse library');
  await page.getByPlaceholder('Find a device or band').fill('wavelength');
  await page.locator('.og-table b').filter({hasText:'Custom wavelength'}).click();
  expect(await ids()).toEqual(['log10LambdaUm']);
  expect(errors).toEqual([]);
});

test('telescope graphs reproduce the legacy calibrated bytes',async({page})=>{
  test.setTimeout(300000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/');
  await page.waitForFunction(()=>!!window.__galaxyViewer);
  await page.evaluate(()=>window.__galaxyViewer!.setObs({freezeDetectorNoise:true,detectorFrame:7}));
  await page.locator('[data-panel=observation]').click();
  const read=()=>page.evaluate(async()=>{
    const api=window.__galaxyViewer!;
    const options={stage:'calibrated' as const,width:64,height:64};
    await api.renderSceneLinearB64(options);
    return (await api.renderSceneLinearB64(options)).b64;
  });
  for (const [name,survey] of [['SDSS','sdss_opt'],['JWST NIRCam','jwst_nircam'],['Hubble ACS','hst_true_halpha']] as const) {
    await page.getByText('Browse library').click();
    await page.locator('.og-table button').filter({hasText:name}).first().click();
    const hardware={sdss_opt:'sdss_2p5m',jwst_nircam:'jwst_nircam',hst_true_halpha:'hst_acs'};
    await page.waitForFunction(id=>window.__galaxyViewer!.getState().camera.deviceId===id,hardware[survey]);
    const actual=await read();
    await page.evaluate(pid=>window.__galaxyViewer!.setSurveyPreset(pid),survey);
    expect(actual===await read(),name).toBe(true);
  }
});

test('presentation processing preserves every linear tap',async({page})=>{
  test.setTimeout(300000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/');
  await page.waitForFunction(()=>!!window.__galaxyViewer);
  await page.locator('[data-panel=observation]').click();
  await page.getByText('Browse library').click();
  await page.getByText('JWST press (NIRCam+MIRI)',{exact:true}).click();
  const ids=()=>page.locator('#gui-dock .field:visible').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-control')));
  await page.getByRole('button',{name:'Process',exact:true}).click();
  expect(await ids()).toEqual(['pressShoulder','pressDetail','pressSaturation']);
  await page.getByRole('button',{name:'Display',exact:true}).click();
  expect(await ids()).toEqual(['presentMode','displayGainMult','displayGamut']);
  const result=await page.evaluate(async()=>{
    const api=window.__galaxyViewer!;
    if (!api.getState().obs.pressProcessing) throw Error('Press graph not installed');
    api.setObs({freezeDetectorNoise:true,detectorFrame:7});
    const same=[];
    for (const stage of ['raster','scene','optics','calibrated','tauV'] as const) {
      const read=async(pressProcessing:boolean)=>{
        api.setObs({pressProcessing});
        return (await api.renderSceneLinearB64({stage,width:64,height:64})).b64;
      };
      await read(false);
      const linear=await read(false);
      if (linear.length && linear===await read(true)) same.push(stage);
    }
    return same;
  });
  expect(result).toEqual(['raster','scene','optics','calibrated','tauV']);
});

test('default field contains the HDF population in the linear F606W scene', async ({page}) => {
  test.setTimeout(180000);
  await page.goto('/');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry);
  const result = await page.evaluate(async () => {
    const v = window.__galaxyViewer!;
    v.setContinuousRender(false);
    const {camera, obs} = v.getState();
    const width = 720, height = 450;
    const n = width * height;
    const focal = camera.focalLength_mm! * camera.framingCrop! * height / camera.sensorShortMm!;
    const x = width / (2*focal), y = height / (2*focal);
    const deg2 = 4*Math.atan(x*y/Math.sqrt(1+x*x+y*y)) * (180/Math.PI)**2;
    // Subtract identical foregrounds. Detect strict eight-neighbour maxima
    // above the smooth web floor, before PSF, shot noise and display.
    const scene = async () => (await v.renderSceneLinear({width,height,stage:'scene'})).slice(n,2*n);
    const field = await scene();
    obs.enableDeepField = false;
    const foreground = await scene();
    const delta = field.map((f,i) => f - foreground[i]!);
    const neighbours = [-width-1,-width,-width+1,-1,1,width-1,width,width+1];
    const centres: number[] = [];
    // The catalogue continues to 29.8. Apply the published 28.5
    // limit to five-pixel-wide apertures around candidate peaks.
    const limit = 10**(0.4*(22.5-28.5));
    for (let i = 2*width; i < n-2*width; i++) {
      if (i%width < 2 || i%width >= width-2 || delta[i]! <= 5e-5 ||
          !neighbours.every(j => delta[i]! > delta[i+j]!)) continue;
      let flux = 0;
      for (let y=-2; y<=2; y++)
        for (let x=-2; x<=2; x++) flux += delta[i+y*width+x]!;
      if (flux >= limit) centres.push(i);
    }
    // DD/RR - 1. Integrate the rectangular window overlap over an
    // annulus so a uniform population has zero expected excess.
    const peaks = centres.length;
    const scale = 206264.806 / focal;
    const w = (width-2)*scale, h = (height-2)*scale;
    const randomCDF = (r:number) =>
      (Math.PI*w*h*r*r - 4*(w+h)*r**3/3 + r**4/2)/(w*h)**2;
    function excess(lo:number, hi:number) {
      let pairs = 0;
      for (const [k,i] of centres.entries()) {
        for (let l=0; l<k; l++) {
          const j = centres[l]!;
          const d = scale*Math.hypot(i%width-j%width, Math.floor(i/width)-Math.floor(j/width));
          if (d>=lo && d<hi) pairs++;
        }
      }
      return pairs/(peaks*(peaks-1)/2*(randomCDF(hi)-randomCDF(lo)))-1;
    }
    return {deg2, peaks, close:excess(.6,1.5), far:excess(6,12), flux:delta.reduce((a,b)=>a+b,0)};
  });
  // Metcalfe et al. Table 10. Allow for blending, dust and field variance.
  const expected = result.deg2 * 1313400;
  expect(expected).toBeCloseTo(585, -1);
  expect(result.peaks / expected).toBeGreaterThan(0.8);
  expect(result.peaks / expected).toBeLessThan(1.2);
  expect(result.close).toBeGreaterThan(result.far + 0.1);
  expect(result.close).toBeLessThan(1.5);
  expect(result.flux / expected).toBeGreaterThan(0.015);
  expect(result.flux / expected).toBeLessThan(0.045);
});

test('Galaxy experimental flags survive Copy permalink and can be disabled independently', async ({page}) => {
  test.setTimeout(240000);
  const check = async (g1b: boolean, g2: boolean) => {
    await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry);
    await page.locator('[data-panel=galaxy]').click();
    const section = page.locator('[data-section=Experimental]');
    for (const [key, checked] of Object.entries({g1b, g2})) {
      expect(new URL(page.url()).searchParams.get(key)).toBe(checked ? '1' : null);
      await expect(section.locator('#field-' + key)).toBeChecked({checked});
    }
  };
  const toggle = async (key: string) => {
    const old = page.url();
    await page.locator('#field-' + key).click();
    await page.waitForURL(url => url.href !== old);
  };
  await page.goto('/');
  await check(false, false);
  await page.evaluate(() => window.__galaxyViewer!.setParams({seed: 628}));
  await toggle('g2');
  await check(false, true);
  await toggle('g1b');
  await check(true, true);
  await page.getByRole('button', {name: 'Copy permalink', exact: true}).click();
  await page.reload();
  await check(true, true);
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().params.seed)).toBe(628);
  await toggle('g2');
  await check(true, false);
  await toggle('g1b');
  await check(false, false);
});
