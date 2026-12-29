import {expect,test} from '@playwright/test';

test('switch devices, inspect, edit, wire and reopen a link',async({page,isMobile:mobile})=>{
  test.setTimeout(300000);
  if (!mobile) await page.setViewportSize({width:960,height:640});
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
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  const initial=await page.evaluate(()=>window.__galaxyViewer!.getState().obs);
  expect(initial).toMatchObject({artefactMode:'none',cameraPreset:'ideal_space',exposureProgram:'Auto',
    meteringMode:'matrix',autoExposure:false,displayGainMult:1,presentMode:1});
  expect(initial.tonemapMode).toBeUndefined();
  await page.evaluate(()=>window.__galaxyViewer!.setObs({freezeDetectorNoise:true}));
  await click('Observe');
  const fields=page.locator('#gui-dock .field:visible');
  const ids=()=>fields.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-control')));
  await expect(page.locator('.body-camera strong')).toHaveText('Ideal space camera');
  await expect(page.getByRole('button',{name:'Auto',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await ids()).toEqual(['freezeDetectorNoise','meteringMode']);
  await expect(page.locator('.body-camera')).toContainText('ISO',{timeout:30000});
  for (const [stage,expected] of Object.entries({
    Optics:['apertureDiameterM','unlockOptics','focalLength_mm'], Filters:['bandR','bandG','bandB'],
    Medium:[], Process:['halphaNarrowbandWeight'],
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
  // Allow for device loss between the picker and the fence.
  await page.waitForFunction(async()=>{
    const renderer=window.__galaxyRenderer;
    if (!renderer?.ready || window.__galaxyViewer?.getState().camera.deviceId!=='hst_acs') return false;
    try {
      await renderer.waitForGpuIdle();
      return true;
    } catch(error) {
      if (error instanceof DOMException && error.name==='AbortError') return false;
      throw error;
    }
  },null,{timeout:90000});
  await expect(page.getByRole('button',{name:'Auto',exact:true})).toHaveAttribute('aria-pressed','true');
  await click('Survey replay');
  await expect(page.locator('.body-camera')).toContainText('Registered survey timing');
  await click('Manual');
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
  expect(await ids()).toEqual(['filmLeak','filmLeakStyle','filmGrainPerExposure']);
  await expect(page.locator('#field-filmLeak')).toHaveValue('0');
  await expect(page.locator('#field-filmGrainPerExposure')).not.toBeChecked();
  await click('Process');
  expect(await ids()).toContain('filmAgeYears');
  expect(await ids()).toContain('filmDust');
  expect(await ids()).not.toContain('filmDevelopmentMin');
  await expect(page.locator('.body-camera')).toContainText('ISO 800');
  await click('Open graph ↗');
  await loaded();
  await shot('cinestill');
  await click('Camera');
  await click('Av');
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().obs.filmProgram)).toBe('Av');
  await click('Exposure');
  expect(await ids()).toContain('meteringMode');
  expect(await ids()).not.toContain('filmSeconds');
  await click('Optics');
  expect(await ids()).toContain('filmAperture');
  await click('Browse library');
  await page.getByPlaceholder('Find a device or band').fill('wavelength');
  await page.locator('.og-table b').filter({hasText:'Custom wavelength'}).click();
  expect(await ids()).toEqual(['log10LambdaUm','lambdaR','widthR','lambdaG','widthG','lambdaB','widthB']);
  expect(errors).toEqual([]);
});

test('telescope graphs reproduce the legacy calibrated bytes',async({page})=>{
  test.setTimeout(300000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/?scenario=spiral');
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
    await page.getByRole('button',{name:'Survey replay',exact:true}).click();
    const actual=await read();
    await page.evaluate(pid=>{
      window.__galaxyViewer!.setSurveyPreset(pid);
      window.__galaxyViewer!.setObs({exposureProgram:undefined});
    },survey);
    expect(actual===await read(),name).toBe(true);
  }
});

test('presentation processing preserves every linear tap',async({page})=>{
  test.setTimeout(300000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/?scenario=spiral');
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
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry);
  const result = await page.evaluate(async () => {
    const v = window.__galaxyViewer!;
    v.setContinuousRender(false);
    v.setCamera({zoom:1.15});
    v.setSurveyPreset('hst_true_halpha');
    // The HDF census is extragalactic. Exclude Milky Way stars.
    v.setObs({enableForegroundStars:false});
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
    // Milky Way stars keep their own switch with the deep field off or empty.
    const total = (a:number[]) => a.reduce((s,f) => s+f, 0);
    obs.enableForegroundStars = true;
    const stars = total(await scene()) - total(foreground);
    obs.enableDeepField = true;
    obs.deepFieldDensity = 0;
    const empty = await scene();
    obs.enableForegroundStars = false;
    const starsInEmpty = total(empty) - total(await scene());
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
      // Subtract the local unresolved background before applying an
      // isolated-source flux limit. Reject knots of a brighter peak
      // inside the same aperture.
      if (flux < limit || i%width<5 || i%width>=width-5 || i<5*width || i>=n-5*width) continue;
      const ring:number[]=[];
      let brightest = true;
      for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++){
        const d2=x*x+y*y, f=delta[i+y*width+x]!;
        if(d2>=16 && d2<=25)ring.push(f);
        if(d2<=6.25 && f>delta[i]!)brightest=false;
      }
      ring.sort((a,b)=>a-b);
      if (brightest && flux-25*ring[ring.length>>1]! >= limit) centres.push(i);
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
    // The census covers 23.5–28.5 only. Assign each pixel above the web
    // floor to the maximum reached by steepest ascent, and drop segments
    // brighter than 23.5. A single V≈19 field galaxy (0.2 per frame at
    // real counts) would otherwise decide the integrated light alone.
    const owner = new Int32Array(n).fill(-1);
    const climb = (i:number):number => {
      const path:number[] = [];
      while (owner[i] === -1) {
        path.push(i);
        let next = i;
        const x = i%width;
        for (const j of neighbours) {
          const k = i+j;
          if (k<0 || k>=n || Math.abs(k%width-x)>1) continue;
          if (delta[k]! > delta[next]!) next = k;
        }
        if (next === i) { owner[i] = i; break; }
        i = next;
      }
      for (const k of path) owner[k] = owner[i]!;
      return owner[i]!;
    };
    const segments = new Map<number,number>();
    for (let i = 0; i < n; i++) {
      if (delta[i]! <= 5e-5) continue;
      const peak = climb(i);
      segments.set(peak,(segments.get(peak) ?? 0)+delta[i]!);
    }
    const bright = 10**(0.4*(22.5-23.5));
    let flux = 0;
    for (let i = 0; i < n; i++)
      if (delta[i]! <= 5e-5 || segments.get(owner[i]!)! < bright) flux += delta[i]!;
    return {deg2, peaks, close:excess(.6,1.5), far:excess(6,12), flux, stars, starsInEmpty};
  });
  // Metcalfe et al. Table 10. Allow for blending, dust and field variance.
  const expected = result.deg2 * 1313400;
  // The default G2 size law changes the angular area at fixed scene zoom.
  expect(expected).toBeCloseTo(603, -1);
  expect(result.peaks / expected).toBeGreaterThan(0.8);
  expect(result.peaks / expected).toBeLessThan(1.2);
  expect(result.close).toBeGreaterThan(result.far + 0.1);
  expect(result.close).toBeLessThan(1.5);
  expect(result.flux / expected).toBeGreaterThan(0.015);
  expect(result.flux / expected).toBeLessThan(0.12);
  expect(result.stars).toBeGreaterThan(0);
  expect(result.starsInEmpty).toBeGreaterThan(0);
});

test('Ideal meters through the lens and honours priorities',async({page})=>{
  test.setTimeout(180000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  const result=await page.evaluate(async()=>{
    const v=window.__galaxyViewer!;
    const read=async(patch:Parameters<typeof v.setObs>[0])=>{
      v.setObs(patch);
      // An isolated calibrated capture meters immediately at this grid.
      await v.renderSceneLinearB64({stage:'calibrated',width:320,height:240});
      return v.readAutoExposureState();
    };
    v.setContinuousRender(false);
    const centre=await read({freezeDetectorNoise:true,meteringMode:'centre'});
    const spot=await read({meteringMode:'spot'});
    const matrix=await read({meteringMode:'matrix'});
    const program=await read({exposureProgram:'P',iso:400});
    const av=await read({exposureProgram:'Av',apertureDiameterM:5});
    const tv=await read({exposureProgram:'Tv',exposureTimeSec:30,apertureDiameterM:undefined});
    const manual=await read({exposureProgram:'M',exposureTimeSec:7,iso:800});
    return {centre,spot,matrix,program,av,tv,manual};
  });
  const [t,n,L,iso]=result.centre;
  expect(t).toBeGreaterThan(0);
  expect(n*n/t).toBeCloseTo(L*iso/12.5,6);
  expect(result.spot[2]).toBeGreaterThan(L);
  expect(result.matrix[2]).not.toBe(L);
  expect(result.program[3]).toBe(400);
  // Same focal length. Auto is a fixed 2.4 m telescope, Av opens to 5 m.
  expect(result.av[1]/n).toBeCloseTo(2.4/5,5);
  expect(t).toBeLessThanOrEqual(1200);
  expect(result.tv[0]).toBe(30);
  expect(result.manual[0]).toBe(7);
  expect(result.manual[3]).toBe(800);
});

test('Galaxy experimental flags survive Copy permalink and can be disabled independently', async ({page}) => {
  test.setTimeout(240000);
  const check = async (g1b: boolean, g2: boolean, initial = false) => {
    await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry);
    await page.locator('[data-panel=galaxy]').click();
    const section = page.locator('[data-section=Experimental]');
    for (const [key, checked] of Object.entries({g1b, g2})) {
      expect(new URL(page.url()).searchParams.get(key)).toBe(initial ? null : checked ? '1' : key === 'g2' ? '0' : null);
      await expect(section.locator('#field-' + key)).toBeChecked({checked});
    }
  };
  const toggle = async (key: string) => {
    const old = page.url();
    await page.locator('#field-' + key).click();
    await page.waitForURL(url => url.href !== old);
  };
  await page.goto('/?scenario=spiral');
  await check(false, true, true);
  await toggle('g2');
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

test('full-quality display survives zoom and device round trips', async ({page}) => {
  test.setTimeout(180000);
  await page.setViewportSize({width: 640, height: 480});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry);
  const result = await page.evaluate(async () => {
    const viewer = window.__galaxyViewer!;
    const renderer = window.__galaxyRenderer!;
    const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const {camera, params, obs} = viewer.getState();
    viewer.setObs({freezeDetectorNoise: true, autoExposure: false, exposureProgram: undefined});
    const zoom = 1.15;
    async function frame(reference = false) {
      await renderer.waitForGpuIdle();
      // Copy synchronously, before WebGPU expires the current drawable.
      renderer.render(params, camera, obs, false, false, false, undefined, undefined, reference);
      if (canvas.width !== innerWidth || canvas.height !== innerHeight ||
          renderer.telemetry.gpuTier !== 0 || renderer.telemetry.catalogueReduced)
        throw Error('Reduced display frame');
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(canvas, 0, 0);
      const rgba = ctx.getImageData(0, 0, copy.width, copy.height).data;
      if (!rgba.some((v,i) => i % 4 !== 3 && v > 10)) throw Error('Empty display');
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', rgba))).join('.');
    }
    viewer.setCamera({zoom});
    const initial = await frame(true);
    for (let i = 1; i <= 10; i++) {
      viewer.setCamera({zoom: zoom / (1 + i / 3)});
      await renderer.waitForGpuIdle();
      renderer.render(params, camera, obs);
    }
    viewer.setCamera({zoom});
    const restored = await frame();
    async function switchTo(survey: 'sdss_opt' | 'hst_true_halpha', device: string) {
      viewer.setSurveyPreset(survey);
      while (camera.deviceId !== device) await new Promise(requestAnimationFrame);
    }
    await switchTo('sdss_opt', 'sdss_2p5m');
    const sdss = await frame(true);
    await switchTo('hst_true_halpha', 'hst_acs');
    const hst = await frame();
    await switchTo('sdss_opt', 'sdss_2p5m');
    const switched = await frame();
    return {initial, restored, sdss, hst, switched};
  });
  expect(result.restored).toBe(result.initial);
  expect(result.hst).not.toBe(result.sdss);
  expect(result.switched).toBe(result.sdss);
});

import { displayFrame } from './display-frame';

test('Human eye resolves native samples after JWST', async ({page}) => {
  test.setTimeout(180000);
  await page.setViewportSize({width:960,height:640});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyRenderer?.gpu.frames);
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  await page.evaluate(()=>window.__galaxyViewer!.setSurveyPreset('jwst_feast_rgb'));
  await page.waitForFunction(()=>window.__galaxyViewer!.getState().camera.deviceId==='jwst_nircam');
  const frame = await page.evaluate(displayFrame,'Human eye');
  expect(frame.device).toBe('human_eye');
  expect(frame.invalid).toBe(0);
  expect(frame.variation).toBeGreaterThan(.05);
  await expect(page.locator('.body-camera strong')).toHaveText('Human eye');
  await expect(page.locator('#stat-band')).toHaveText('F625W · F555W · F475W');
});

test('a stationary manual exposure repeats across 30 display frames', async ({page}) => {
  test.setTimeout(180000);
  await page.setViewportSize({width:384,height:384});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyRenderer?.gpu.frames);
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  const result = await page.evaluate(async()=>{
    const renderer = window.__galaxyRenderer!;
    const {params,camera,obs} = window.__galaxyViewer!.getState();
    Object.assign(obs,{autoExposure:false,exposureProgram:undefined,exposureTimeSec:500,
      freezeDetectorNoise:false,artefactMode:'cosmic',stackCount:1});
    const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext('2d',{willReadFrequently:true})!;
    let first:Uint8ClampedArray | undefined;
    for (let i=0;i<30;i++) {
      await renderer.waitForGpuIdle();
      renderer.render(params,camera,obs,false,false,false,undefined,undefined,true);
      ctx.drawImage(canvas,0,0);
      const bytes = ctx.getImageData(0,0,copy.width,copy.height).data;
      if (!first) first = bytes;
      else if (bytes.some((v,j)=>v!==first![j])) return i;
    }
    return new Set(first).size > 16 ? 30 : 0;
  });
  expect(result).toBe(30);
});

test('the presented Auto view holds still with cosmic rays on', async ({page}) => {
  test.setTimeout(180000);
  await page.setViewportSize({width:384,height:384});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyRenderer?.gpu.frames && window.__galaxyViewer);
  // The owner's iPhone state: default Auto metering with an explicit overlay.
  await page.evaluate(()=>window.__galaxyViewer!.setObs({artefactMode:'cosmic'}));
  await page.waitForTimeout(7000);
  const result = await page.evaluate(async()=>{
    const renderer = window.__galaxyRenderer!;
    const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext('2d',{willReadFrequently:true})!;
    // An idle session presents nothing new, so the shown picture is unchanged.
    const frames = renderer.gpu.frames;
    for (let i=0;i<30;i++) await new Promise(requestAnimationFrame);
    const rendered = renderer.gpu.frames-frames;
    // A presented WebGPU canvas expires, so capture forced redraws of the same
    // state. Each forced redraw also steps the settled meter by a few parts in
    // 1e8, which may move a rare pixel across one output level. A new noise or
    // particle realisation would instead change most pixels.
    const {params,camera,obs} = window.__galaxyViewer!.getState();
    let first:Uint8ClampedArray | undefined, changed = 0, step = 0;
    for (let i=0;i<30;i++) {
      await renderer.waitForGpuIdle();
      renderer.render(params,camera,obs,false,false,false,undefined,undefined,true);
      ctx.drawImage(canvas,0,0);
      const bytes = ctx.getImageData(0,0,copy.width,copy.height).data;
      if (!first) { first = bytes; continue; }
      let n = 0;
      bytes.forEach((v,j)=>{ if (v!==first![j]) { n++; step = Math.max(step,Math.abs(v-first![j]!)); } });
      changed = Math.max(changed,n/bytes.length);
    }
    return {rendered,changed,step,levels:new Set(first).size};
  });
  expect(result.levels).toBeGreaterThan(16);
  expect(result.rendered).toBe(0);
  expect(result.changed).toBeLessThan(1e-4);
  expect(result.step).toBeLessThanOrEqual(1);
});

// Run the deadline in Playwright so it also covers a blocked browser main
// thread (e.g. synchronous canvas readback), where page timers cannot fire.
async function observeStep<T>(name:string, run:()=>Promise<T>) {
  try {
    return await test.step(name,run,{timeout:45_000});
  } catch (error) {
    throw new Error(`${name}: ${error}`, {cause:error});
  }
}

// ACS Instrument Handbook (WFC, cosmic rays): 1.5 to 3 percent of pixels are
// affected in a 1000 s exposure. See docs/cosmic-rays.md.
test('cosmic rays match the ACS/WFC hit fraction and are rejected from stacks', async ({page}) => {
  test.setTimeout(120_000);
  await page.goto('/?scenario=spiral');
  await observeStep('First spiral WebGPU frame',()=>page.waitForFunction(
    ()=>window.__galaxyRenderer?.gpu.frames && !!window.__galaxyViewer));
  const result = await observeStep('ACS/WFC calibrated cosmic-ray readbacks',()=>page.evaluate(async()=>{
    const renderer = window.__galaxyRenderer!;
    const viewer = window.__galaxyViewer!;
    viewer.setSurveyPreset('hst_true_halpha');
    viewer.setObs({freezeDetectorNoise:true,autoExposure:false,exposureProgram:undefined,exposureTimeSec:1000});
    const {camera} = viewer.getState();
    if (camera.deviceId !== 'hst_acs') throw Error(`Expected ACS, got ${camera.deviceId}`);
    // Crop until one display pixel samples about one native WFC pixel.
    viewer.setCamera({framingCrop:6*(camera.framingCrop ?? 1)});
    // Session readback suspends display draws that would overwrite the
    // optics uniforms while the GPU buffer is being mapped.
    const read = (artefactMode:'none'|'cosmic',stackCount:number,detectorFrame=11)=>{
      viewer.setObs({artefactMode,stackCount,detectorFrame});
      return viewer.renderSceneLinear({stage:'calibrated',width:384,height:384});
    };
    const clean = await read('none',1), other = await read('none',1,12);
    // @ts-expect-error private uniform shadow: display pixels per native pixel
    const pitch = renderer.resources.camOpticsF32[24] as number;
    const n = clean.length/3;
    // Two noise realisations: the robust spread of their difference is √2 σ.
    const sigma = [0,1,2].map(b=>{
      const d = Array.from({length:n},(_,i)=>Math.abs(other[b*n+i]!-clean[b*n+i]!)).sort((x,y)=>x-y);
      return d[n>>1]!/0.6745/Math.SQRT2;
    });
    // The same seeds draw the same photons and reads, so only the hits differ.
    const hits = (a:number[],b:number[],scale:number)=>[0,1,2].map(k=>{
      let c=0;
      for (let i=0;i<n;i++) if (a[k*n+i]!-b[k*n+i]! > 5*sigma[k]!*scale) c++;
      return c/n;
    });
    const single = hits(await read('cosmic',1),clean,1);
    const stack = hits(await read('cosmic',4),await read('none',4),.5);
    return {pitch,single,stack};
  }));
  expect(result.pitch).toBeGreaterThan(1);
  expect(result.pitch).toBeLessThan(1.5);
  for (const fraction of result.single) {
    expect(fraction).toBeGreaterThan(.01);
    expect(fraction).toBeLessThan(.035);
  }
  const mean = (x:number[])=>x.reduce((a,b)=>a+b)/x.length;
  expect(mean(result.stack)).toBeLessThan(mean(result.single)/20);
});

test('survey colour does not depend on the exposure Auto or Manual picks',async({page})=>{
  test.setTimeout(150_000);
  await page.setViewportSize({width:512,height:384});
  await page.goto('/?scenario=spiral');
  await observeStep('First spiral WebGPU frame',()=>page.waitForFunction(
    ()=>window.__galaxyRenderer?.gpu.frames && !!window.__galaxyViewer));
  await page.evaluate(()=>{
    const v=window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setPreset('spiral');
  });
  for (const pid of ['hst_true_halpha','sdss_gri','legacy_grz'] as const) {
    const rows=[];
    for (const patch of [{exposureProgram:undefined},{exposureProgram:'Auto'},{exposureProgram:'M',exposureTimeSec:300},
      {exposureProgram:'M',exposureTimeSec:3000}] as const) {
      const label = patch.exposureProgram==='M' ? `M ${patch.exposureTimeSec}s` : patch.exposureProgram ?? 'replay';
      const row=await observeStep(`${pid} ${label} display and colour readback`,()=>page.evaluate(async({pid,patch})=>{
        const v=window.__galaxyViewer!, r=window.__galaxyRenderer!;
        if (!patch.exposureProgram) v.setSurveyPreset(pid);
        v.setObs({...patch,freezeDetectorNoise:true,detectorFrame:5});
        // Changing program snaps the meter on the first draw. Wait for the
        // submitted work before forcing a fresh snapshot for this exposure.
        await r.waitForGpuIdle();
        const {params,camera,obs}=v.getState();
        r.render(params,camera,obs,false,false,false,undefined,undefined,true);
        const c=document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
        const copy=document.createElement('canvas');
        const w=copy.width=c.width, h=copy.height=c.height;
        const ctx=copy.getContext('2d')!;
        ctx.drawImage(c,0,0);
        const d=ctx.getImageData(0,0,w,h).data;
        // Median CIELAB a*, b* of 9×9-averaged unsaturated disc pixels.
        const lin=(x:number)=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
        const f=(t:number)=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116;
        const as:number[]=[], bs:number[]=[];
        for (let y=8;y<h-8;y+=3) for (let x=8;x<w-8;x+=3) {
          const m=[0,0,0];
          let peak=0;
          for (let j=-4;j<=4;j++) for (let i=-4;i<=4;i++) {
            const k=4*((y+j)*w+x+i);
            for (let ch=0;ch<3;ch++) { m[ch]=m[ch]!+d[k+ch]!/81; peak=Math.max(peak,d[k+ch]!); }
          }
          if (peak>=245) continue;
          const [R,G,B]=m.map(lin) as [number,number,number];
          const X=f((.4124564*R+.3575761*G+.1804375*B)/.95047), Y=f(.2126729*R+.7151522*G+.072175*B),
            Z=f((.0193339*R+.119192*G+.9503041*B)/1.08883);
          const L=116*Y-16;
          if (L<30 || L>75) continue;
          as.push(500*(X-Y)); bs.push(200*(Y-Z));
        }
        const med=(a:number[])=>a.sort((p,q)=>p-q)[a.length>>1]!;
        return [med(as),med(bs)];
      },{pid,patch}));
      rows.push(row);
    }
    // Survey replay is the reference. Before the fix ACS read a* -18 (green).
    const [replay,...rest]=rows;
    for (const row of rest) {
      expect(Math.abs(row[0]!-replay![0]!),pid+' a*').toBeLessThan(4);
      expect(Math.abs(row[1]!-replay![1]!),pid+' b*').toBeLessThan(4);
    }
  }
});

// A non-finite pixel at the nucleus once became an orange, magenta or black
// 512 px square after the wide PSF transform on iPhone. Keep the linear frame
// finite where the galaxy is brightest, across the survey PSF paths.
test('keeps the nucleus frame finite through every PSF path',async({page})=>{
  test.setTimeout(240000);
  await page.goto('/');
  await expect(page.locator('#stat-backend')).toHaveText('WebGPU',{timeout:90000});
  for (const surveyPreset of [undefined,'hst_true_halpha','legacy_grz'] as const) {
    for (const [inclDeg,zoom] of [[75,1],[88,6]] as const) {
      const bad=await page.evaluate(async({surveyPreset,inclDeg,zoom})=>{
        const v=window.__galaxyViewer!;
        if (surveyPreset) v.setSurveyPreset(surveyPreset);
        v.setCameraMode('orbit');
        v.setCamera({inclDeg,azDeg:47,zoom});
        for (let i=0;i<15;i++) await new Promise(requestAnimationFrame);
        const f=await v.renderSceneLinear({});
        return f.filter(x=>!Number.isFinite(x)||x<0).length;
      },{surveyPreset,inclDeg,zoom});
      expect(bad,`${surveyPreset??'default'} incl ${inclDeg} zoom ${zoom}`).toBe(0);
    }
  }
});

test('Hubble press keeps a blank sky dark at the full visit dose',async({page})=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:640,height:480});
  await page.goto('/');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  await page.locator('[data-panel=observation]').click();
  await page.getByText('Browse library').click();
  await page.locator('.og-table').getByText('Hubble press',{exact:true}).click();
  const {seconds,reads,mean,rms}=await page.evaluate(async()=>{
    const v=window.__galaxyViewer!, r=window.__galaxyRenderer!;
    v.setGuiVisible(false);
    v.setObs({detectorFrame:42,freezeDetectorNoise:true,enableDeepField:false,
      enableForegroundStars:false,enableLensedSource:false,cirrusStrength:0});
    v.setCamera({mode:'fly',flyPos:[0,0,-25],flyQuat:[0,0,0,1],fovYDeg:.015});
    for(let i=0;i<45;i++) await new Promise(requestAnimationFrame);
    await r.waitForGpuIdle();
    const {params,camera,obs}=v.getState();
    r.render(params,camera,obs,false,false,false,undefined,undefined,true);
    const canvas=document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const {width,height}=canvas;
    const ctx=new OffscreenCanvas(width,height).getContext('2d')!;
    ctx.drawImage(canvas,0,0);
    const pixels=ctx.getImageData(0,0,width,height).data;
    let sum=0,energy=0;
    for(let i=0;i<pixels.length;i+=4){
      const y=(.299*pixels[i]!+.587*pixels[i+1]!+.114*pixels[i+2]!)/255;
      sum+=y;
      energy+=y*y;
    }
    const [seconds,,,,reads]=await r.readExposurePlan();
    const mean=sum/(width*height);
    return {seconds,reads,mean,rms:Math.sqrt(energy/(width*height)-mean*mean)};
  });
  expect(seconds).toBeCloseTo(600,1);
  expect(reads).toBe(16);
  expect(mean).toBeLessThan(.04);
  expect(rms).toBeGreaterThan(.001);
  expect(rms).toBeLessThan(.04);
});
