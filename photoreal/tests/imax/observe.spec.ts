import {expect,test} from '@playwright/test';

test('IMAX gates, shutter, metering and tracked captures',async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  const select=async(name:string)=>{
    await click('Browse library');
    await page.locator('.og-table button').filter({hasText:name}).first().click();
  };
  const state=()=>page.evaluate(()=>window.__galaxyViewer!.getState().obs);
  await click('Observe');
  await select('IMAX 15/70 (Vision3 500T)');
  expect(await state()).toMatchObject({filmProgram:'Auto',filmAutomatic:true,filmTracking:true});
  await click('Optics');
  await page.locator('#field-imaxLens').selectOption('40');
  expect(await state()).toMatchObject({filmDevice:'imax_500t_40',filmAperture:4});
  await click('Exposure');
  await click('Try a tracked exposure');
  expect((await state()).filmSeconds).toBeGreaterThan(100);
  await click('Auto');
  await expect(page.locator('#field-meteringMode')).toHaveValue('spot');
  await click('24 fps · 180° shutter');
  expect(await state()).toMatchObject({filmSeconds:1/48,filmTracking:false,filmAutomatic:false});
  await select('IMAX digital (Alexa 65)');
  expect(await state()).toMatchObject({exposureProgram:'Auto'});
  await expect.poll(async()=>page.evaluate(async()=>{
    const [t,n,,iso]=await window.__galaxyViewer!.readAutoExposureState();
    return t!>0 && t!<=358/7200+1e-7 && n!>=2.799 && n!<=22 && iso!>=200 && iso!<=3200;
  })).toBe(true);
  await click('Try a tracked stack');
  expect(await state()).toMatchObject({exposureProgram:'M',exposureTimeSec:1/48,stackCount:1440});
  await click('Auto · spot');
  await expect.poll(async()=>(await state()).apertureDiameterM,{timeout:90000}).toBeGreaterThan(0);
  await click('24 fps · 180° shutter');
  expect(await state()).toMatchObject({exposureProgram:'M',exposureTimeSec:1/48,stackCount:1});
  await select('Hubble ACS');
  expect((await state()).apertureDiameterM).toBeUndefined();
  expect(errors).toEqual([]);
});
