import { expect, test, type Page } from '@playwright/test';
import { cameraFocalPx, cameraRotationMatrix, mat3ToQuat } from '../src/rosse-core/camera';
import { laplacianSpeckle, spatialSpeckle, SPECKLE_FRACTION, SPECKLE_RMS, temporalSpeckle } from './speckle';

test('limits inside-disc speckle on the default Navigate flight', async ({page}) => {
  test.setTimeout(180000);
  await page.goto('/?scenario=spiral');
  // The viewer can be installed while the first pipeline is compiling.
  // Animation callbacks alone do not guarantee a rendered canvas.
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  const direction = await page.evaluate(() => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setCameraMode('fly');
    v.setCamera({fovYDeg:55}); // Explicit wide lens. Switching controls now retains the telescope.
    const eye = v.getState().camera.flyPos!;
    return eye.map(x => x / Math.hypot(...eye));
  });
  // Travel through the default disc, keeping the entry orientation.
  // Beyond the far side Auto raises ISO as the disc leaves the frame.
  for (const distance of [.5, .12, -.18, -1.2]) {
    const {width,height} = await page.evaluate(async ({direction,distance}) => {
      const v = window.__galaxyViewer!;
      v.setCamera({flyPos: direction.map(x => x * distance) as [number,number,number]});
      for (let i = 0; i < 45; i++) await new Promise(requestAnimationFrame);
      // At the far side the meter can still be adapting after 45 callbacks.
      // Compare the same settled exposure on fast and slow hosts. Check
      // convergence independently of the display statistics under test.
      let previous = (await v.readAutoExposureState())[2];
      for (let attempt = 0; attempt < 24; attempt++) {
        for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
        const current = (await v.readAutoExposureState())[2];
        if (current > 0 && Math.abs(current - previous) < .05 * current) break;
        if (attempt === 23) throw Error('Stellar view did not settle at ' + distance);
        previous = current;
      }
      await window.__galaxyRenderer!.waitForGpuIdle();
      const {width,height} = v.getState().camera;
      return {width,height};
    }, {direction,distance});
    if (distance < -1) {
      await expect.poll(() => page.evaluate(async () =>
        (await window.__galaxyViewer!.readAutoExposureState())[3]), {timeout:30000}).toBeGreaterThan(10000);
    }
    for (const mode of ['fly','orbit'] as const) {
      await page.evaluate(mode=>window.__galaxyViewer!.setCameraMode(mode),mode);
      const png = await page.locator('#galaxy-canvas').screenshot();
      const stats = await page.evaluate(async ({width,height,data}) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        // Sample detector centres once, independent of device pixel ratio.
        const ctx = new OffscreenCanvas(width,height).getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image,0,0,width,height);
        const rgb = ctx.getImageData(0,0,width,height).data;
        const high = (i: number) => rgb[i]! -
          (rgb[i-4]! + rgb[i+4]! + rgb[i-4*width]! + rgb[i+4*width]!) / 4;
        let energy = 0, isolated = 0, chroma = 0, light = 0;
        for (let y=1; y<height-1; y++) for (let x=1; x<width-1; x++) {
          const i = 4*(width*y+x);
          const r = high(i), b = high(i+2);
          const residual = (r+high(i+1)+b)/3;
          energy += residual**2;
          chroma += (r-b)**2;
          isolated += Number(Math.abs(residual)>20);
          light += rgb[i+1]!;
        }
        const n = (width-2)*(height-2);
        return {rms:Math.sqrt(energy/n), fraction:isolated/n, colour:Math.sqrt(chroma/n), mean:light/n};
      }, {width,height,data:png.toString('base64')});
      console.log({mode,distance,...stats});
      // Allow sparse stellar cores and dust edges above the smooth chord
      // reference. A blank or severely underexposed disc must also fail.
      if (distance > -.2) expect.soft(stats.mean).toBeGreaterThan(55);
      expect.soft(stats.rms).toBeLessThan(3);
      expect.soft(stats.fraction).toBeLessThan(.003);
      expect.soft(stats.colour).toBeLessThan(6);
    }
    await page.evaluate(()=>window.__galaxyViewer!.setCameraMode('fly'));
  }
});

test('fits stellar PSFs and checks temporal speckle on the Navigate flight', async ({page}) => {
  test.setTimeout(420000); // PSF fits take seconds per frame on the CPU
  await page.goto('/?scenario=spiral');
  // The viewer can be installed while the first pipeline is compiling.
  // Animation callbacks alone do not guarantee a rendered canvas.
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  const direction = await page.evaluate(() => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setCameraMode('fly');
    v.setCamera({fovYDeg:55}); // Explicit wide lens. Switching controls now retains the telescope.
    const eye = v.getState().camera.flyPos!;
    return eye.map(x => x / Math.hypot(...eye));
  });
  // Travel through the default disc, keeping the entry orientation.
  // Beyond the far side Auto raises ISO as the disc leaves the frame.
  for (const distance of [.5, .12, -.18, -1.2]) {
    const {width,height} = await page.evaluate(async ({direction,distance}) => {
      const v = window.__galaxyViewer!;
      v.setCamera({flyPos: direction.map(x => x * distance) as [number,number,number]});
      for (let i = 0; i < 45; i++) await new Promise(requestAnimationFrame);
      // At the far side the meter can still be adapting after 45 callbacks.
      // Compare the same settled exposure on fast and slow hosts. Check
      // convergence independently of the display statistics under test.
      let previous = (await v.readAutoExposureState())[2];
      for (let attempt = 0; attempt < 24; attempt++) {
        for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
        const current = (await v.readAutoExposureState())[2];
        if (current > 0 && Math.abs(current - previous) < .05 * current) break;
        if (attempt === 23) throw Error('Stellar view did not settle at ' + distance);
        previous = current;
      }
      await window.__galaxyRenderer!.waitForGpuIdle();
      const {width,height} = v.getState().camera;
      return {width,height};
    }, {direction,distance});
    if (distance < -1) {
      await expect.poll(() => page.evaluate(async () =>
        (await window.__galaxyViewer!.readAutoExposureState())[3]), {timeout:30000}).toBeGreaterThan(10000);
    }
    // Hold exposure for both terms. Explicit detector indices also force
    // a redraw on idle views, without relying on camera motion.
    const plan = await page.evaluate(async () => {
      const v = window.__galaxyViewer!;
      const [t,,,iso,count] = await window.__galaxyRenderer!.readExposurePlan();
      const {obs} = v.getState();
      const held = {exposureProgram:obs.exposureProgram, exposureTimeSec:obs.exposureTimeSec, iso:obs.iso, stackCount:obs.stackCount,
        detectorFrame:obs.detectorFrame};
      v.setObs({exposureProgram:'M', exposureTimeSec:t, iso, stackCount:Math.round(count)});
      return {...v.getState().camera, held};
    });
    const draw = async (detectorFrame: number) => {
      await page.evaluate(detectorFrame => window.__galaxyViewer!.setObs({detectorFrame}), detectorFrame);
      await settle(page);
      return grab(page, width, height);
    };
    for (const mode of ['fly','orbit'] as const) {
      await page.evaluate(mode=>window.__galaxyViewer!.setCameraMode(mode),mode);
      const frame = await draw(1);
      const second = await draw(2);
      const speckle = spatialSpeckle(frame.image, {repeat: second.image});
      const old = laplacianSpeckle(frame.image);
      console.log({mode,distance,stars:speckle.stars,noise:speckle.noise,raw:speckle.raw,rms:speckle.rms,fraction:speckle.fraction,sources:speckle.sources,
        laplacian:old,colour:frame.colour,mean:frame.mean});
      // Speckle is what point-source fits leave: single-pixel peaks and
      // structure that is not PSF-shaped. A blank or severely
      // underexposed disc must also fail.
      if (distance > -.2) expect.soft(frame.mean).toBeGreaterThan(55);
      expect.soft(speckle.rms, `${mode} ${distance} rms`).toBeLessThan(SPECKLE_RMS);
      expect.soft(speckle.fraction, `${mode} ${distance} fraction`).toBeLessThan(SPECKLE_FRACTION);
      expect.soft(frame.colour).toBeLessThan(6);
    }
    await page.evaluate(()=>window.__galaxyViewer!.setCameraMode('fly'));
    // Temporal term: a small turn under a held exposure. Frame t warped
    // through the known rotation must match frame t+1 (popping, flicker).
    const a = await draw(3);
    const from = {rotation: cameraRotationMatrix(plan), focal: cameraFocalPx(plan)};
    const turn = 1.37 / from.focal; // about 1.4 px at the centre
    const R = cameraRotationMatrix({...plan, winding: 1});
    const c = Math.cos(turn), s = Math.sin(turn);
    const rows = [0,1,2].map(i => c*R[i]! - s*R[6+i]!).concat([R[3]!,R[4]!,R[5]!], [0,1,2].map(i => s*R[i]! + c*R[6+i]!));
    const moved = await page.evaluate(q => {
      const v = window.__galaxyViewer!;
      v.setCamera({flyQuat: q});
      return v.getState().camera;
    }, mat3ToQuat(new Float32Array(rows)));
    const b = await draw(4);
    const repeat = await draw(5);
    const to = {rotation: cameraRotationMatrix(moved), focal: cameraFocalPx(moved)};
    const temporal = temporalSpeckle(a.image, b.image, from, to, repeat.image);
    console.log({temporal: true, distance, ...temporal, from, to});
    if (process.env.SPECKLE_DUMP) {
      const fs = await import('node:fs');
      fs.writeFileSync(`${process.env.SPECKLE_DUMP}/temporal-${distance}.json`, JSON.stringify({from, to, width, height}));
    }
    expect.soft(temporal.rms, `temporal ${distance} rms`).toBeLessThan(SPECKLE_RMS);
    expect.soft(temporal.fraction, `temporal ${distance} fraction`).toBeLessThan(SPECKLE_FRACTION);
    await page.evaluate(({q, held}) => {
      const v = window.__galaxyViewer!;
      v.setObs(held);
      v.setCamera({flyQuat: q});
    }, {q: plan.flyQuat!, held: plan.held});
  }
});

/** Let the view converge after a change, without waiting on exposure. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (let i = 0; i < 45; i++) await new Promise(requestAnimationFrame);
    await window.__galaxyRenderer!.waitForGpuIdle();
  });
}

/** The canvas sampled once per detector pixel, independent of device pixel
 * ratio, with the chroma and level statistics of the display. */
async function grab(page: Page, width: number, height: number) {
  const png = await page.locator('#galaxy-canvas').screenshot();
  const out = await page.evaluate(async ({width,height,data}) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const ctx = new OffscreenCanvas(width,height).getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image,0,0,width,height);
    const rgb = ctx.getImageData(0,0,width,height).data;
    const high = (i: number) => rgb[i]! -
      (rgb[i-4]! + rgb[i+4]! + rgb[i-4*width]! + rgb[i+4*width]!) / 4;
    let chroma = 0, light = 0;
    for (let y=1; y<height-1; y++) for (let x=1; x<width-1; x++) {
      const i = 4*(width*y+x);
      chroma += (high(i)-high(i+2))**2;
      light += rgb[i+1]!;
    }
    const n = (width-2)*(height-2);
    let bytes = '';
    for (let i = 0; i < rgb.length; i += 0x8000) bytes += String.fromCharCode(...rgb.subarray(i, i + 0x8000));
    return {colour:Math.sqrt(chroma/n), mean:light/n, rgba:btoa(bytes)};
  }, {width,height,data:png.toString('base64')});
  const image = {width, height, data: new Uint8Array(Buffer.from(out.rgba, 'base64'))};
  if (process.env.SPECKLE_DUMP) {
    const fs = await import('node:fs');
    const name = `${process.env.SPECKLE_DUMP}/${Date.now()}-${width}x${height}.rgba`;
    // Frames are written in capture order: fly twice, orbit twice, then t, t+1, t+1 again per stop.
    fs.writeFileSync(name, image.data);
  }
  return {image, colour: out.colour, mean: out.mean};
}


test('same sensor and pose in Orbit and Fly across the device library',async({page})=>{
  test.setTimeout(3600000);
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,500));});
  await page.setViewportSize({width:640,height:480});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  await page.locator('[data-panel=observation]').click();
  const names=await page.evaluate(()=>{
    document.querySelector<HTMLButtonElement>('.body-camera .og-header button')!.click();
    const names=Array.from(document.querySelectorAll('.og-table button b'),b=>b.textContent!);
    document.querySelector('dialog.observe')!.dispatchEvent(new Event('cancel'));
    return names;
  });
  for (const [index,name] of names.entries()) {
    if (process.env.CAMERA_ONLY && !new RegExp(process.env.CAMERA_ONLY).test(name)) continue;
    const metrics=await page.evaluate(async index=>{
      const v=window.__galaxyViewer!, renderer=window.__galaxyRenderer!;
      v.setCameraMode('orbit');
      document.querySelector<HTMLButtonElement>('.body-camera .og-header button')!.click();
      document.querySelectorAll<HTMLButtonElement>('.og-table button')[index]!.click();
      v.setObs({freezeDetectorNoise:true,adaptationTimeSec:.1});
      const {params,camera:c,obs}=v.getState();
      const automatic=obs.filmDevice && obs.filmDevice!=='telescope' ? obs.filmAutomatic : obs.exposureProgram==='Auto';
      const {width:w,height:h}=c;
      const canvas=document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
      const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true})!;
      const results=[];
      // Advance the meter clock between independent pointings without
      // changing the exposure program or the noise sequence.
      const now=performance.now.bind(performance);
      let offset=0;
      performance.now=()=>now()+offset;
      try {
        for(const [d,inc] of [[10,0],[1.6,90.28],[.15,87]] as const) {
          const focal=h*.5/Math.tan(55*Math.PI/360);
          v.setCamera({mode:'orbit',inclDeg:inc,azDeg:22.43,paDeg:-32.2,panGal:[0,0,0],
            orbitDistance:d,zoom:focal/(d*c.baseScale256*Math.min(w,h)/256)});
          const draw=(sample=obs)=>{
            offset+=30000;
            renderer.render(params,c,sample);
          };
          const capture=(sample=obs)=>{
            draw(sample);
            ctx.drawImage(canvas,0,0,w,h);
            return ctx.getImageData(0,0,w,h).data;
          };
          draw(); draw();
          const a=capture();
          v.setCameraMode('fly');
          const b=capture();
          let max=0,error=0;
          for(let i=0;i<a.length;i++){
            const delta=Math.abs(a[i]!-b[i]!);
            error+=delta;
            max=Math.max(max,delta);
          }
          // Independent equal-dose samples remove scene detail. The variance
          // of a difference is twice that of one read.
          const ref=capture({...obs,freezeDetectorNoise:false,detectorFrame:params.seed+30000});
          const stats=[a,b].map(rgb=>{
            const noise=(i:number)=>(rgb[i]!-ref[i]!)*Math.SQRT1_2;
            const high=(i:number)=>noise(i)-(noise(i-4)+noise(i+4)+noise(i-4*w)+noise(i+4*w))/4;
            let clips=0,energy=0,colour=0,isolated=0,light=0;
            for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
              const i=4*(y*w+x),r=high(i),g=high(i+1),blue=high(i+2);
              const residual=(r+g+blue)/3;
              energy+=residual**2;
              colour+=(r-blue)**2;
              isolated+=Number(Math.abs(residual)>20);
              clips+=Number(Math.max(rgb[i]!,rgb[i+1]!,rgb[i+2]!)===255);
              light+=rgb[i+1]!;
            }
            const n=(w-2)*(h-2);
            return [light/n,Math.sqrt(energy/n),isolated/n,Math.sqrt(colour/n),clips/n];
          });
          results.push({d,max,error:error/a.length,stats});
        }
      } finally {performance.now=now;}
      // Select an actual supported time in the panel, then check that
      // navigation and repeated metering cannot overwrite Manual.
      const select=(label:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>('.body-camera .modes button'))
        .find(b=>b.textContent===label)!.click();
      select('Manual');
      const film=obs.filmDevice && obs.filmDevice!=='telescope';
      const eye=c.deviceId==='human_eye';
      const count=eye ? 1 : 3;
      if (film) v.setObs({filmSeconds:2,stackCount:count});
      else v.setObs({stackCount:count});
      const time=film ? obs.filmSeconds! : obs.exposureTimeSec!;
      const snapshot=JSON.stringify(obs);
      let manual=time>0 && (film ? !obs.filmAutomatic : obs.exposureProgram==='M');
      for (const mode of ['orbit','fly'] as const) {
        v.setCameraMode(mode);
        renderer.render(params,c,obs);
        if (!film) {
          const [t,,,,n]=await renderer.readExposurePlan();
          manual &&= Math.abs(t-time)<.0001 && n===count;
        }
        manual &&= snapshot===JSON.stringify(obs);
      }
      select('Survey replay');
      const replay=film ? !!obs.surveyReplay : !obs.exposureProgram;
      select('Auto');
      await renderer.waitForGpuIdle();
      return {automatic,results,manual,replay};
    },index);
    console.log(name,JSON.stringify(metrics));
    expect.soft(metrics.automatic,name).toBe(true);
    expect.soft(metrics.manual,name+' Manual').toBe(true);
    expect.soft(metrics.replay,name+' replay').toBe(true);
    for(const {d,max,error,stats} of metrics.results){
      const id=name+' '+d;
      expect.soft(max,id).toBe(0);
      expect.soft(error,id).toBe(0);
      // W12 false-colour IR slides (Aerochrome 1443, EIR) see almost no
      // night-sky light through the yellow filter and sit at datasheet
      // Dmax: green 3.66 D (AS-77 p.10) / 3.68 D (TI-2323 p.7) transmits
      // 2e-4, under one 8-bit sRGB level. The previous data's swapped
      // 3.31 D let a single level through (2026 film audit).
      const dmax=/\+ No\. 12/.test(name);
      for(const s of stats) {
        if (!dmax) expect.soft(s[0],id).toBeGreaterThan(0);
        expect.soft(s[1],id).toBeLessThan(3);
        expect.soft(s[2],id).toBeLessThan(.003);
        expect.soft(s[3],id).toBeLessThan(6);
        expect.soft(s[4],id).toBeLessThan(.01);
      }
    }
  }
});

test('deep optical zoom preserves the same off-axis scene across frames', async ({page})=>{
  test.setTimeout(180000);
  await page.setViewportSize({width:512,height:512});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry?.backend==='webgpu');
  const results=await page.evaluate(async()=>{
    const v=window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setObs({cameraPreset:'ideal_space',freezeDetectorNoise:true,enableDeepField:false,
      exposureProgram:undefined,autoExposure:false});
    const {focalLength_mm,orbitDistance}=v.getState().camera;
    const results=[];
    for (const factor of [1e4,1e6]) {
      v.setCamera({panGal:[.95,.42,0],inclDeg:22,focalLength_mm:focalLength_mm!*factor});
      const read=()=>v.renderSceneLinear({width:128,height:128,stage:'scene'});
      await read();
      const a=await read();
      await new Promise(requestAnimationFrame);
      const b=await read();
      let peak=0,delta=0,low=Infinity;
      for (let j=0;j<128*128;j++) {
        peak=Math.max(peak,a[j]!);
        low=Math.min(low,a[j]!);
        delta=Math.max(delta,Math.abs(a[j]!-b[j]!));
      }
      const camera=v.getState().camera;
      results.push({peak,low,relative:delta/peak,sameDistance:camera.orbitDistance===orbitDistance,
        ratio:camera.focalLength_mm!/focalLength_mm!});
    }
    return results;
  });
  for (const [i,r] of results.entries()) {
    expect(r.sameDistance).toBe(true);
    expect(r.ratio).toBeCloseTo([1e4,1e6][i]!);
    expect(r.peak).toBeGreaterThan(0);
    expect(r.peak).toBeGreaterThan(r.low);
    expect(r.relative).toBeLessThan(1e-5);
  }
});

test('option-wheel changes the lens without moving the camera or cropping the detector',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  const before=await page.evaluate(()=>{
    const v=window.__galaxyViewer!;
    v.setGuiVisible(false);
    return v.getState().camera;
  });
  await page.locator('#galaxy-canvas').hover();
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0,-120);
  await page.keyboard.up('Alt');
  await page.waitForFunction(f=>window.__galaxyViewer!.getState().camera.focalLength_mm!>f,before.focalLength_mm!);
  const after=await page.evaluate(()=>window.__galaxyViewer!.getState().camera);
  expect(after.orbitDistance).toBe(before.orbitDistance);
  expect(after.sensorShortMm).toBe(before.sensorShortMm);
  expect(after.framingCrop).toBe(before.framingCrop);
  expect(after.digitalZoom).toBe(before.digitalZoom);
});

test('F-wheel sweeps the observing wavelength in orbit and fly, shift-wheel keeps fly speed',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  await page.evaluate(()=>window.__galaxyViewer!.setGuiVisible(false));
  const um=()=>page.evaluate(()=>window.__galaxyViewer!.getState().obs.bandWavelengthsUm[1]);
  const before=await um();
  await page.locator('#galaxy-canvas').hover();
  await page.keyboard.down('KeyF');
  await page.mouse.wheel(0,-120);
  await page.keyboard.up('KeyF');
  const after=await um();
  expect(after).toBeGreaterThan(before);
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().camera.mode ?? 'orbit')).toBe('orbit');
  await page.evaluate(()=>window.__galaxyViewer!.setCamera({mode:'fly'}));
  const speed=await page.evaluate(()=>window.__galaxyViewer!.getState().camera.flySpeed ?? 0);
  await page.keyboard.down('KeyF');
  await page.mouse.wheel(0,120);
  await page.keyboard.up('KeyF');
  expect(await um()).toBeLessThan(after);
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().camera.flySpeed ?? 0)).toBe(speed);
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().camera.mode)).toBe('fly');
  const lambda=await um();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0,-120);
  await page.keyboard.up('Shift');
  expect(await um()).toBe(lambda);
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().camera.flySpeed ?? 0)).toBeGreaterThan(speed);
  await page.keyboard.press('KeyF');
  expect(await page.evaluate(()=>window.__galaxyViewer!.getState().camera.mode ?? 'orbit')).toBe('orbit');
});

test('orbit wheel moves the camera and keeps the field of view',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry);
  const before=await page.evaluate(()=>{
    const v=window.__galaxyViewer!;
    v.setGuiVisible(false);
    return v.getState().camera;
  });
  await page.locator('#galaxy-canvas').hover();
  await page.mouse.wheel(0,240);
  await page.waitForFunction(d=>window.__galaxyViewer!.getState().camera.orbitDistance!>d,before.orbitDistance!);
  await page.waitForTimeout(400);
  const after=await page.evaluate(()=>window.__galaxyViewer!.getState().camera);
  expect(after.focalLength_mm).toBe(before.focalLength_mm);
  expect(after.fovYDeg).toBe(before.fovYDeg);
});
