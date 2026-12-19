import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window { gpuCounts: () => number[] }
}

async function start(page: Page) {
  await page.setViewportSize({width: 640, height: 536});
  await page.goto('/?gpuDebug&scenario=spiral');
  await page.waitForFunction(() => window.__galaxyRenderer?.gpu.frames);
}

async function recovered(page: Page, generation: number) {
  await page.waitForFunction(g => {
    const renderer = window.__galaxyRenderer!;
    return renderer.ready && renderer.generation > g && !document.querySelector('#graphics-status');
  }, generation);
}

test('destroy mid-render and recover five times with the same pixels, settings and allocation counts', async ({page}) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    // Headless Chrome can configure an extended canvas even on an SDR host.
    const media = window.matchMedia.bind(window);
    window.matchMedia = query => media(query === '(dynamic-range: high)' ? 'all' : query);
    // Count actual allocations, including telescope and temporary buffers.
    // destroy() on the device releases every remaining allocation together.
    const live = new Map<GPUDevice, Set<GPUBuffer | GPUTexture>>();
    const original = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function(descriptor) {
      const device = await original.call(this, descriptor);
      const objects = new Set<GPUBuffer | GPUTexture>();
      live.set(device, objects);
      void device.lost.then(() => live.delete(device));
      for (const method of ['createBuffer', 'createTexture'] as const) {
        const create = device[method].bind(device);
        Object.defineProperty(device, method, {value: (desc: GPUBufferDescriptor & GPUTextureDescriptor) => {
          const object = create(desc);
          objects.add(object);
          const destroy = object.destroy.bind(object);
          object.destroy = () => { objects.delete(object); destroy(); };
          return object;
        }});
      }
      return device;
    };
    window.gpuCounts = () => {
      const objects = [...live.values()].flatMap(set => [...set]);
      const buffers = objects.filter(o => o instanceof GPUBuffer);
      return [live.size, buffers.length, objects.length - buffers.length, buffers.reduce((n,b) => n + b.size, 0)];
    };
  });
  await start(page);
  await page.evaluate(() => {
    const viewer = window.__galaxyViewer!;
    viewer.setGuiVisible(false);
    viewer.setCamera({azDeg: 43, inclDeg: 29, zoom: 1.37});
    // Ideal Auto adapts even with legacy autoExposure off. Hold the meter fixed.
    viewer.setObs({presentMode: 1, preferHdrDisplay: true, displayGamut: 'display-p3',
      tonemapMode: 'filmic_aces', autoExposure: false, exposureProgram:'M', freezeDetectorNoise: true, exposureScale: 1.25});
  });
  // Establish the baseline only once the requested HDR view has
  // drawn and its queue has drained on a stable device generation.
  await page.waitForFunction(async () => {
    const r = window.__galaxyRenderer!;
    if (!r.ready) return false;
    const generation = r.generation;
    await new Promise(requestAnimationFrame);
    try {
      await r.waitForGpuIdle();
      return r.ready && r.generation === generation && !document.querySelector('#graphics-status');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      throw error;
    }
  });
  const sample = () => page.evaluate(async () => {
    const r = window.__galaxyRenderer!;
    const {camera, params, obs} = window.__galaxyViewer!.getState();
    for (let i = 0; i < 16; i++) {
      r.render(params, camera, obs);
      await r.waitForGpuIdle();
    }
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 67;
    const ctx = canvas.getContext('2d')!;
    r.render(params, camera, obs);
    const source = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const config = source.getContext('webgpu')!.getConfiguration()!;
    const output = [config.format, config.colorSpace, config.toneMapping?.mode];
    ctx.drawImage(source, 0, 0, 80, 67);
    const pixels = [...ctx.getImageData(0, 0, 80, 67).data].filter((_,i) => i % 4 !== 3);
    return {camera, params, obs, pixels, output, counts: window.gpuCounts(), generation: r.generation};
  });
  const before = await sample();
  expect(Math.max(...before.pixels)).toBeGreaterThan(10);
  console.log('Negotiated output', before.output);
  expect(before.output[0]).toBe('rgba16float');
  expect(['display-p3', 'rec2100-pq']).toContain(before.output[1]);
  expect(before.output[2]).toBe('extended');
  expect(before.counts[0]).toBe(1);
  expect(before.counts[1]).toBeGreaterThan(20);
  console.log('Live devices, buffers, textures, buffer bytes', before.counts);
  let generation = before.generation;
  for (let i = 0; i < 5; i++) {
    await page.evaluate(i => {
      const r = window.__galaxyRenderer!;
      const {camera, params, obs} = window.__galaxyViewer!.getState();
      r.render(params, camera, obs);
      if (i % 2) window.__gpuFault!('unknown');
      else r.device!.destroy();
    }, i);
    await recovered(page, generation);
    const after = await sample();
    generation = after.generation;
    expect(after.camera).toEqual(before.camera);
    expect(after.params).toEqual(before.params);
    expect(after.obs).toEqual(before.obs);
    expect(after.output).toEqual(before.output);
    expect(after.counts).toEqual(before.counts);
    const mae = after.pixels.reduce((n,v,j) => n + Math.abs(v - before.pixels[j]!), 0) / after.pixels.length;
    console.log('Generation', generation, 'mean absolute pixel error', mae, after.counts);
    expect(mae).toBe(0);
  }
  await page.evaluate(() => window.__gpuFault!('hdr'));
  await expect(page.locator('#status-banner')).toContainText('using SDR');
  const fallback = await sample();
  expect(fallback.output[0]).toBe(await page.evaluate(() => navigator.gpu.getPreferredCanvasFormat()));
  expect(fallback.output[1]).toBe('display-p3');
  expect(fallback.obs).toEqual(before.obs);
  expect(errors).toEqual([]);
});

test('pauses on pagehide and zero size, resumes and reports worker, data and numerical faults', async ({page}) => {
  await start(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  expect(await page.evaluate(() => window.__galaxyRenderer!.ready)).toBe(false);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await page.locator('#galaxy-canvas').evaluate(el => el.style.width = '0');
  await page.waitForFunction(() => !window.__galaxyRenderer!.ready);
  await page.locator('#galaxy-canvas').evaluate(el => el.style.width = '');
  await page.waitForFunction(() => window.__galaxyRenderer!.ready);
  for (const [kind, message] of [
    ['worker','Retrying once'], ['timeout','on the main thread'], ['asset','embedded defaults'],
    ['numeric','Non-finite'], ['hdr','using SDR'], ['exception','Exception probe'], ['rejection','Rejection probe'],
  ] as const) {
    await page.evaluate(kind => window.__gpuFault!(kind), kind);
    await expect(page.locator('#status-banner')).toContainText(message);
  }
  await page.evaluate(() => window.__gpuFault!('rejection'));
  await expect(page.getByText(/Rejection probe/)).toHaveCount(1);
});

test('allocation failures reduce budgets without changing requested quality', async ({page}) => {
  test.setTimeout(100000);
  await start(page);
  for (const kind of ['oom','heap'] as const) {
    const generation = await page.evaluate(kind => {
      const g = window.__galaxyRenderer!.generation;
      window.__gpuFault!(kind);
      return g;
    }, kind);
    await recovered(page, generation);
    await expect(page.locator('#status-banner')).toContainText('reduced splat budget');
    expect(await page.locator('#galaxy-canvas').evaluate(el => (el as HTMLCanvasElement).width)).toBeLessThan(640);
  }
});

for (const [kind, message] of [
  ['adapter','No graphics adapter'], ['limits','maxComputeWorkgroupStorageSize'],
  ['pipeline','rasterTiles'], ['canvas','Canvas configuration'],
] as const) {
  test(`${kind} failure explains and retries`, async ({page}) => {
    await start(page);
    await page.evaluate(kind => window.__gpuFault!(kind), kind);
    await expect(page.locator('#graphics-status')).toContainText(message, {timeout: 30000});
    await page.getByRole('button', {name:'Retry'}).click();
    await recovered(page, 1);
  });
}

test('recovers from a stale Pages bundle after bounded reloads', async ({page}) => {
  let attempts = 0;
  await page.route('**/assets/main-*.js', route => {
    attempts++;
    return attempts <= 2 ? route.abort() : route.continue();
  });
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyRenderer?.gpu.frames);
  expect(attempts).toBe(3);
});

test('starts after a transient missing adapter and rebuilds a lost readback', async ({page}) => {
  await page.addInitScript(() => {
    const request = navigator.gpu.requestAdapter.bind(navigator.gpu);
    let attempts = 0;
    navigator.gpu.requestAdapter = options => ++attempts === 1 ? Promise.resolve(null) : request(options);
  });
  await start(page);
  const generation = await page.evaluate(async () => {
    const r = window.__galaxyRenderer!;
    const generation = r.generation;
    const read = window.__galaxyViewer!.renderSceneLinear({width:128,height:96});
    window.__gpuFault!('unknown');
    await read.catch(() => undefined);
    return generation;
  });
  await recovered(page, generation);
  expect(await page.evaluate(async () => {
    const values = await window.__galaxyViewer!.renderSceneLinear({width:128,height:96});
    return values.length === 128 * 96 * 3 && values.every(Number.isFinite) && values.some(n => n > 0);
  })).toBe(true);
});

test('reloads and keeps the view when the browser refuses a new adapter after a loss', async ({page}) => {
  test.setTimeout(150000);
  await start(page);
  await page.evaluate(() => window.__galaxyViewer!.setCamera({azDeg: 43, inclDeg: 29, zoom: 1.37}));
  await page.waitForFunction(() => window.__galaxyRenderer!.gpu.frames > 2);
  // As WebKit does after a loss: every later adapter request on this page
  // returns null. Set after load, so the reloaded page has a real adapter.
  const reloaded = page.waitForEvent('load', {timeout: 60000});
  await page.evaluate(() => {
    navigator.gpu.requestAdapter = () => Promise.resolve(null);
    window.__galaxyRenderer!.device!.destroy();
  });
  await reloaded;
  await page.waitForFunction(() => window.__galaxyRenderer?.gpu.frames, null, {timeout: 90000});
  const camera = await page.evaluate(() => window.__galaxyViewer!.getState().camera);
  expect(camera.azDeg).toBeCloseTo(43, 6);
  expect(camera.inclDeg).toBeCloseTo(29, 6);
  expect(camera.zoom).toBeCloseTo(1.37, 6);
  await expect(page.locator('#status-banner')).toContainText('reloaded to recover the graphics device');
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('rosse.recovery.reloads')!).count)).toBe(1);
  // An explained loss (destroy) teaches no smaller area.
  expect(await page.evaluate(() => localStorage.getItem('rosse.gpu.safeArea'))).toBeNull();
});

test('rebuild a tracked film exposure and meter after device loss', async ({page}) => {
  await start(page);
  await page.evaluate(() => window.__galaxyViewer!.setObs({
    filmDevice:'portra',filmTracking:true,filmAutomatic:false,filmSeconds:3200,
    displayGamut:'display-p3',preferHdrDisplay:true,freezeDetectorNoise:true,
  }));
  const sample = async () => {
    await page.waitForFunction(() => window.__galaxyRenderer?.filmReading?.includes('3200'));
    return page.evaluate(() => {
      const renderer = window.__galaxyRenderer!;
      const {params,camera,obs} = window.__galaxyViewer!.getState();
      renderer.render(params,camera,obs);
      const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
      const copy = document.createElement('canvas');
      copy.getContext('2d')!.drawImage(canvas,0,0,300,150);
      return {pixels:copy.toDataURL(),format:canvas.getContext('webgpu')!.getConfiguration()!.format};
    });
  };
  const before = await sample();
  expect(before.format).toBe(await page.evaluate(() => navigator.gpu.getPreferredCanvasFormat()));
  const generation = await page.evaluate(() => {
    const r = window.__galaxyRenderer!;
    r.device!.destroy();
    return r.generation;
  });
  await recovered(page,generation);
  expect(await sample()).toEqual(before);
});
