import { expect, test } from '@playwright/test';

test('limits inside-disc speckle on the default Navigate flight', async ({page}) => {
  test.setTimeout(180000);
  await page.goto('/');
  // The viewer can be installed while the first pipeline is compiling.
  // Animation callbacks alone do not guarantee a rendered canvas.
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  const direction = await page.evaluate(() => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setCameraMode('fly');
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
    console.log({distance,...stats});
    // Allow sparse stellar cores and dust edges above the smooth chord
    // reference. A blank or severely underexposed disc must also fail.
    if (distance > -.2) expect.soft(stats.mean).toBeGreaterThan(55);
    expect.soft(stats.rms).toBeLessThan(3);
    expect.soft(stats.fraction).toBeLessThan(.003);
    expect.soft(stats.colour).toBeLessThan(6);
  }
});
