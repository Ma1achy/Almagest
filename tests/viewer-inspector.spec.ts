import { expect, test } from '@playwright/test';
import { drawn, read, set, shown, useDevice } from './interface';

test('keeps the rendered viewport with its scene and observation settings', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto('/?scenario=spiral');
  await drawn(page);
  // Schedule an edited scene without waiting for its next animation frame. The picture is kept on this device, the file can be saved.
  const kept = await page.evaluate(async () => {
    window.__galaxyViewer!.setParams({ ...{ privateNote: 'do not export' }, seed: 70325 });
    window.__galaxyViewer!.setCamera({ inclDeg: 44 });
    window.__galaxyViewer!.setObs({ enableDust: false });
    const { digicam } = window.__interface!;
    await digicam.shoot();
    return Array.from(new Uint8Array(await digicam.pictures[0]!.file!.arrayBuffer()));
  });
  const png = Buffer.from(kept);
  const canvasSize = await page.locator('#galaxy-canvas').evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  let metadata;
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    const end = offset + length + 12;
    expect(end).toBeLessThanOrEqual(png.length);
    if (png.toString('ascii', offset + 4, offset + 8) === 'iTXt') {
      const text = png.toString('utf8', offset + 8, end - 4);
      const header = 'Almagest viewport\0\0\0\0\0';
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
  await drawn(page);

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
  await page.goto('/?scenario=antennae_merger');
  await drawn(page);
  await set(page, 'mTime', 6);
  await page.keyboard.press('Backspace');
  await expect.poll(() => read(page, 'mTime')).not.toBe(6);
  await page.keyboard.press('Backslash');
  await expect.poll(() => read(page, 'mTime')).toBe(6);
  await useDevice(page, 'Hubble ACS');
  await set(page, 'readNoiseElectrons', 6);
  await set(page, 'tonemapMode', 'filmic_aces');
  expect(await shown(page, 'luptonQ')).toBe(false);
  expect(await shown(page, 'lensMode')).toBe(false);
  await set(page, 'enableLensing', true);
  await set(page, 'lensMode', 'quasar_cross');
  await set(page, 'enableLensedSource', false);
  expect(await shown(page, 'sourceOffsetX')).toBe(false);
  await set(page, 'developer', true);
  await set(page, 'showHierarchyTree', true);
  const snapshot = () => page.evaluate(() => {
    const {params, camera, obs, debug} = window.__galaxyViewer!.getState();
    return JSON.parse(JSON.stringify({params, camera, obs, debug}));
  });
  const before = await snapshot();
  await page.keyboard.press('Quote');
  await expect(page).toHaveURL(/#state=/);
  const scale = await page.evaluate(() => JSON.parse(atob(location.hash.slice(7).replace(/-/g,'+').replace(/_/g,'/'))).camera.anchor.kpcPerUnit);
  expect(scale).toBeGreaterThan(0);
  before.params.kpcPerUnit ??= scale;
  await page.reload();
  await drawn(page);
  expect(await snapshot()).toEqual(before);
  expect(await read(page, 'scenarioId')).toBe('antennae_merger');
});
