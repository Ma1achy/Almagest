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
  for (const [name,survey] of [['SDSS','sdss_opt'],['JWST','jwst_nircam'],['Hubble','hst_true_halpha']] as const) {
    await page.getByText('Browse library').click();
    await page.locator('.og-table button').filter({hasText:name}).first().click();
    const hardware={sdss_opt:'sdss_2p5m',jwst_nircam:'jwst_nircam',hst_true_halpha:'hst_acs'};
    await page.waitForFunction(id=>window.__galaxyViewer!.getState().camera.deviceId===id,hardware[survey]);
    const actual=await read();
    await page.evaluate(pid=>window.__galaxyViewer!.setSurveyPreset(pid),survey);
    expect(actual===await read(),name).toBe(true);
  }
});
