import {expect,test} from '@playwright/test';

for (const mobile of [false,true]) test.describe(mobile?'phone':'desktop',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile});
  test('switch devices, inspect, edit, wire and reopen a link',async({page})=>{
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
    await click('Browse library');
    await shot('library');
    await page.locator('.og-table button').filter({hasText:'SDSS'}).click();
    await expect(page.locator('.body-camera strong')).toHaveText('SDSS');
    await click('Browse library');
    await page.locator('.og-table button').filter({hasText:'Hubble ACS'}).click();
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
    await page.locator('.og-table button').filter({hasText:'CineStill'}).click();
    // Bring the subject into the wide field of the 50 mm lens.
    await page.evaluate(()=>window.__galaxyViewer!.setCamera({orbitDistance:18}));
    await click('Medium');
    await loaded();
    await shot('cinestill');
    await click('Camera');
    await click('Av');
    expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs.filmProgram)).toBe('Av');
    expect(errors).toEqual([]);
  });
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
    await page.locator('.og-table button').filter({hasText:name}).click();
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
