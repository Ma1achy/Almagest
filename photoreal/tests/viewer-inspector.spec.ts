import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('organises settings, searches hidden controls and preserves viewer actions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toContainText('WebGPU');

  const controls = page.getByRole('complementary', { name: 'Viewer controls' });
  const preset = controls.getByRole('combobox', { name: 'Preset', exact: true });
  await expect(preset).toBeVisible();
  await expect(preset.locator('optgroup[label="Galaxy mergers"]')).toHaveCount(1);
  await expect(controls.getByRole('combobox', { name: 'Observing mode' })).toBeHidden();

  const search = controls.getByRole('searchbox', { name: 'Search settings' });
  await search.fill('aperture');
  await expect(controls.getByRole('slider', {name: 'Aperture m'})).toBeVisible();
  await expect(controls.getByText('Bulge fraction', { exact: true })).toBeHidden();
  await search.fill('camera mode');
  await expect(controls.getByRole('button', { name: 'Orbit', exact: true })).toBeVisible();
  await search.fill('Draine');
  await expect(controls.getByRole('slider', {name: 'Dust reflectivity'})).toBeVisible();
  await search.fill('Orbital tilt');
  await expect(controls.getByRole('checkbox', {name: 'Galaxy merger'})).toBeVisible();
  // Milky Way stars have their own switch, independent of the deep field.
  await search.fill('Foreground stars');
  const stars = controls.getByRole('checkbox', {name: 'Foreground stars'});
  await expect(stars).toBeChecked();
  await stars.click();
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().obs.enableForegroundStars)).toBe(false);
  await stars.click();
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().obs.enableForegroundStars)).toBe(true);
  await search.fill('unavailable-control-key');
  await expect(controls.getByText('No settings match your search.')).toBeVisible();
  await search.press('Escape');
  await expect(preset).toBeVisible();

  const physicalState = () => page.evaluate(() => {
    const {params, camera} = window.__galaxyViewer!.getState();
    // Instruments change sensor and focal length while preserving the view.
    const {deviceId, focalLength_mm, framingCrop, sensorShortMm, ...pose} = camera;
    return {params, pose};
  });
  const sceneBefore = await physicalState();
  await controls.getByRole('button', { name: 'Observe', exact: true }).click();
  await controls.getByRole('button', {name:'Browse library'}).click();
  await page.getByText('Survey view · PHANGS-inspired JWST').click();
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().obs.viewSurveyMode)).toBe('jwst');
  expect(await physicalState()).toEqual(sceneBefore);
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().camera.deviceId)).toBe('jwst_nircam');

  await controls.getByRole('button', { name: 'Navigate', exact: true }).click();
  await controls.getByRole('button', { name: 'Fly', exact: true }).click();
  await expect(page.locator('#stat-camera')).toContainText('Fly');
  await controls.getByRole('button', { name: 'Orbit', exact: true }).click();
  await expect(page.locator('#stat-camera')).toContainText('Orbit');
  await controls.getByRole('button', { name: 'Tools', exact: true }).click();
  await expect(controls.getByRole('heading', { name: 'Performance' })).toBeVisible();

  await page.keyboard.press('Shift+Slash');
  await expect(page.getByRole('dialog')).toBeVisible();
  const credits = page.getByRole('dialog').getByRole('region', {name: 'Credits'});
  await expect(credits.getByText('MaStar population models')).toBeVisible();
  await expect(credits.getByText('CC BY 4.0')).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await controls.getByRole('button', { name: 'Close settings' }).click();
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await expect(controls).toBeHidden();
  await expect(settings).toBeFocused();
  await settings.click();
  await expect(controls).toBeVisible();
  await page.keyboard.press('h');
  await expect(controls).toBeHidden();
  await expect(settings).toBeHidden();
  await page.keyboard.press('h');
  await expect(controls).toBeVisible();
  await page.keyboard.press('Shift+H');
  await expect(settings).toBeFocused();
  await page.keyboard.press('Shift+H');
  await expect(controls.getByRole('button', { name: 'Close settings' })).toBeFocused();

  await controls.getByRole('button', { name: 'Galaxy', exact: true }).click();
  await preset.selectOption({ label: 'Rosse · Merger: long tails (Antennae NGC 4038/39)' });
  expect(await page.evaluate(() => window.__galaxyViewer!.getState().params.seed)).toBe(4038);
  await expect(page.locator('#timeline-bar')).toBeVisible();
  const timeline = controls.getByRole('slider', {name: 'Time', exact: true});
  await expect(timeline).toBeVisible();
  const startEpoch = await timeline.inputValue();
  await timeline.fill('5');
  await expect(timeline).toHaveValue('5');
  await controls.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(timeline).toHaveValue(startEpoch);
  expect(errors).toEqual([]);
});

test('fits the settings and keeps the scene available on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toContainText('WebGPU');
  const controls = page.getByRole('complementary', { name: 'Viewer controls' });
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await expect(controls).toBeVisible();
  await expect(controls.getByRole('searchbox')).toBeHidden();
  const handle = controls.getByRole('button', {name: 'Expand settings'});
  const peek = (await handle.boundingBox())!;
  await page.mouse.move(150, peek.y + 18);
  await page.mouse.down();
  await page.mouse.move(150, peek.y - 100);
  await page.mouse.up();
  await expect(controls.getByRole('searchbox')).toBeVisible();
  await controls.getByRole('button', {name: 'Collapse settings'}).click();
  await expect(controls.getByRole('searchbox')).toBeHidden();
  await controls.getByRole('button', {name: 'Galaxy', exact: true}).click();
  const box = (await controls.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThan(250);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await controls.getByRole('button', { name: 'Enter presentation mode' }).click();
  await expect(controls).toBeHidden();
  const canvas = page.locator('#galaxy-canvas');
  const touch = {pointerId: 4, pointerType: 'touch', clientX: 30, clientY: 60, bubbles: true};
  await canvas.dispatchEvent('pointerdown', touch);
  await canvas.dispatchEvent('pointerup', touch);
  await expect(controls).toBeVisible();
  await controls.getByRole('button', { name: 'Close settings' }).click();
  await expect(settings).toBeVisible();
  await expect(page.locator('#galaxy-canvas')).toBeVisible();
});

test('downloads the rendered viewport with its scene and observation settings', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toContainText('WebGPU');
  const controls = page.getByRole('complementary', { name: 'Viewer controls' });
  const save = controls.getByRole('button', { name: 'Save PNG' });
  await expect(save).toBeVisible();

  // Schedule an edited scene without waiting for its next animation frame.
  const pendingDownload = page.waitForEvent('download');
  await save.evaluate(button => {
    window.__galaxyViewer!.setParams({ ...{ privateNote: 'do not export' }, seed: 70325 });
    window.__galaxyViewer!.setCamera({ inclDeg: 44 });
    window.__galaxyViewer!.setObs({ enableDust: false });
    (button as HTMLButtonElement).click();
  });
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toBe('galaxy-jepa-s0-v4-70325.png');
  const artifact = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(artifact);
  const png = await readFile(artifact);
  const canvasSize = await page.locator('#galaxy-canvas').evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  let metadata;
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    const end = offset + length + 12;
    expect(end).toBeLessThanOrEqual(png.length);
    if (png.toString('ascii', offset + 4, offset + 8) === 'iTXt') {
      const text = png.toString('utf8', offset + 8, end - 4);
      const header = 'Rosse viewport\0\0\0\0\0';
      if (text.startsWith(header)) metadata = JSON.parse(text.slice(header.length));
    }
    offset = end;
  }
  expect(metadata).toMatchObject({
    version: 1,
    viewport: { width: canvasSize[0], height: canvasSize[1] },
    scene: { params: { seed: 70325 }, camera: { schema: 2, navigation: { inclDeg: 44 } }, obs: { enableDust: false } },
    render: { backend: 'webgpu', interactiveScrub: false },
    source: { mode: 'build' },
  });
  expect(metadata.scene.params).not.toHaveProperty('privateNote');
  const colourfulPixels = await page.evaluate(async pngBase64 => {
    const bytes = Uint8Array.from(atob(pngBase64), character => character.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const target = document.createElement('canvas');
    target.width = image.width;
    target.height = image.height;
    const context = target.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, target.width, target.height).data;
    let illuminated = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! > 16 || pixels[i + 1]! > 16 || pixels[i + 2]! > 16) illuminated++;
    }
    image.close();
    return illuminated;
  }, png.toString('base64'));
  expect(colourfulPixels).toBeGreaterThan(100);
});

test('refreshes telescope kernels on sampling changes and reuses them on an unchanged grid', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?scenario=spiral');
  await expect(page.locator('#stat-backend')).toContainText('WebGPU');

  const samples = await page.evaluate(async () => {
    const viewer = window.__galaxyViewer!;
    const renderer = window.__galaxyRenderer!;
    viewer.setContinuousRender(false);
    // TelescopePass uploads the Fourier kernels as storage buffers. Track
    // only its own writes, excluding per-frame camera and scene uploads.
    const {device, telescope} = renderer as unknown as {
      device: GPUDevice;
      telescope: {buffers: GPUBuffer[]};
    };
    const queue = device.queue;
    const writeBuffer = queue.writeBuffer;
    const uploads = new Map<GPUBuffer, Float32Array<ArrayBuffer>>();
    queue.writeBuffer = (...args: Parameters<GPUQueue['writeBuffer']>) => {
      const [buffer, , data] = args;
      if (data instanceof Float32Array && telescope.buffers.includes(buffer)) {
        uploads.set(buffer, data.slice());
      }
      writeBuffer.apply(queue, args);
    };

    // These instruments have fixed optics. Change the angular render grid
    // directly, independently of the viewer's digital crop.
    const steps = [
      ['sdss_2p5m', 1], ['sdss_2p5m', .5], ['sdss_2p5m', 1], ['sdss_2p5m', 2],
      ['hst_acs', 1], ['hst_acs', 2], ['hst_acs', 2],
    ] as const;
    const kernels: Float32Array<ArrayBuffer>[] = [];
    try {
      for (const [cameraPreset, zoom] of steps) {
        viewer.setObs({cameraPreset});
        const { params, camera, obs } = viewer.getState();
        renderer.render(params, {...camera, framingCrop:(camera.framingCrop ?? 1)*zoom}, obs);
        const largest = [...uploads.values()].sort((a, b) => b.length - a.length)[0];
        if (largest) kernels.push(largest);
        uploads.clear();
      }
    } finally {
      queue.writeBuffer = writeBuffer;
    }
    const hashes = await Promise.all(kernels.map(async bytes => {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest)).join(',');
    }));
    return hashes;
  });

  expect(samples).toHaveLength(6);
  expect(samples[0]).not.toEqual(samples[1]);
  expect(samples[2]).toEqual(samples[0]);
  expect(samples[4]).not.toEqual(samples[5]);
});

test('edits, undoes and shares a scene with conditional settings', async ({page}) => {
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => !!window.__galaxyViewer);
  const field = (id: string) => page.locator('#field-' + id);
  const tab = (id: string) => page.locator('[data-panel=' + id + ']').click();
  await field('scenarioId').selectOption({label: 'Rosse · Merger: long tails (Antennae NGC 4038/39)'});
  await field('mTime').fill('6');
  await page.locator('#undo').click();
  await expect(field('mTime')).not.toHaveValue('6');
  await page.keyboard.press('Control+Shift+z');
  await expect(field('mTime')).toHaveValue('6');
  await tab('observation');
  for (const retired of ['cameraPreset','viewSurveyMode','surveyPreset','filmDevice','ccdBleed','artefactMode','enableDetectorNoise']) {
    await expect(field(retired)).toHaveCount(0);
  }
  // The ideal photon counter has no electronic read noise.
  await page.getByRole('button', {name:'Browse library'}).click();
  await page.locator('.og-table button').filter({hasText:'Hubble'}).first().click();
  await page.getByRole('button', {name:'Medium',exact:true}).click();
  await field('readNoiseElectrons').fill('6');
  await page.getByRole('button', {name:'Display',exact:true}).click();
  await page.getByRole('button', {name: 'Auto', exact: true}).click();
  await expect(field('displayGainMult')).toBeHidden();
  await page.getByRole('button', {name:'Exposure',exact:true}).click();
  await expect(field('meteringMode')).toBeVisible();
  await page.getByRole('button', {name:'Display',exact:true}).click();
  await field('tonemapMode').selectOption('filmic_aces');
  await expect(field('luptonQ')).toBeHidden();
  await tab('galaxy');
  await expect(field('lensMode')).toBeHidden();
  await field('enableLensing').check();
  await field('lensMode').selectOption('quasar_cross');
  await expect(field('mTime')).toBeVisible();
  await field('enableLensedSource').uncheck();
  await expect(field('sourceOffsetX')).toBeHidden();
  await tab('analysis');
  await expect(field('shaderDebugMode')).toBeHidden();
  await field('developer').check();
  await field('showHierarchyTree').check();
  const snapshot = () => page.evaluate(() => {
    const {params, camera, obs, debug} = window.__galaxyViewer!.getState();
    return JSON.parse(JSON.stringify({params, camera, obs, debug}));
  });
  const before = await snapshot();
  await page.locator('#copyLink').click();
  await expect(page).toHaveURL(/#state=/);
  // Camera v2 pins the inferred physical scale on the first round trip.
  const scale = await page.evaluate(() => {
    const payload = location.hash.slice(7).replace(/-/g,'+').replace(/_/g,'/');
    return JSON.parse(atob(payload)).camera.anchor.kpcPerUnit;
  });
  expect(scale).toBeGreaterThan(0);
  before.params.kpcPerUnit ??= scale;
  await page.reload();
  await page.waitForFunction(() => !!window.__galaxyViewer);
  expect(await snapshot()).toEqual(before);
  await expect(field('scenarioId').locator('option:checked')).toHaveText(/long tails/);
  await tab('navigation');
  await expect(field('flySpeed')).toBeHidden();
  await page.getByRole('button', {name: 'Fly', exact: true}).click();
  await expect(field('flySpeed')).toBeVisible();
  await expect(field('zoom')).toBeHidden();
  await page.goto('/?dev=1&scenario=spiral');
  await page.waitForFunction(() => !!window.__galaxyViewer);
  await tab('analysis');
  await expect(field('shaderDebugMode')).toBeVisible();
});
