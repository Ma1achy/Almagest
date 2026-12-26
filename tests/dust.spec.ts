import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

test('keeps the S5 dust lane dense without directional streaks', async ({ page }) => {
  await page.setViewportSize({ width: 512, height: 512 });
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => !!window.__galaxyViewer);
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  const extinction = await page.evaluate(async () => {
    // Match the golden fly camera, including the near cut through local dust.
    const viewer = window.__galaxyViewer!;
    viewer.setGuiVisible(false);
    viewer.setPreset('spiral');
    viewer.setParams({ seed: 628 });
    viewer.setObs({
      autoExposure: false,
      exposureProgram: 'Auto',
      freezeDetectorNoise: true,
      adaptationTimeSec: .05,
      displayGainMult: 1,
      motionBlurStrength: 0,
    });
    viewer.setCameraMode('fly');
    viewer.setCamera({
      inclDeg: 45,
      azDeg: 20,
      paDeg: 0,
      winding: 1,
      zoom: 1,
      baseScale256: 75.9375,
      panGal: [0, 0, 0],
      flyPos: [1.88, -0.36, 0.018],
      flyQuat: [-0.5424252, -0.4484119, -0.4526484, 0.54755],
      fovYDeg: 68,
      nearClip: 0.012,
      flyBankRad: 0,
      freeZeroGFly: false,
    });
    for (let i = 0; i < 60; i++) await new Promise(requestAnimationFrame);
    // Measure the actual finite, filtered foreground independently
    // of exposure, stars, tone mapping and detector noise.
    const tau = await viewer.renderSceneLinear({
      width: 512, height: 512, stage: 'tauV', geometryPolicy: 'literal',
    });
    const av = (half: number) => {
      const samples: number[] = [];
      for (let y = 256 - half; y < 256 + half; y++)
        for (let x = 50; x < 460; x++) samples.push(1.086 * tau[y * 512 + x]!);
      samples.sort((a, b) => a - b);
      return samples[samples.length / 2]!;
    };
    viewer.setObs({});
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    // The readback re-sized the march; let the display's running mean hold.
    for (let i = 0; i < 120 && window.__galaxyRenderer!.dustAccumulating; i++) await new Promise(requestAnimationFrame);
    return { band: av(36), centre: av(7) };
  });
  // Read the composited display. A projected column misses the bright
  // background stars and the effect of the optical transfer function.
  const png = await page.locator('#galaxy-canvas').screenshot();
  const { ratio, band, centre } = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const ctx = new OffscreenCanvas(512, 512).getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 512, 512).data;
    const raw = new Float32Array(512 * 512);
    for (let i = 0; i < 512 * 512; i++) raw[i] = (pixels[4 * i]! + pixels[4 * i + 1]! + pixels[4 * i + 2]!) / 3;
    const grey = (x: number, y: number) => raw[y * 512 + x]!;
    let dx = 0,
      dy = 0;
    for (let x = 50; x < 460; x++) {
      for (let y = 40; y < 200; y++) {
        if (x > 50) dx += Math.abs(grey(x, y) - grey(x - 1, y));
        if (y > 40) dy += Math.abs(grey(x, y) - grey(x, y - 1));
      }
    }
    // The strips are read after the same 4 px (sigma) Gaussian blur as the
    // panorama they are compared with, so resolved stars do not set them.
    const k = Array.from({ length: 25 }, (_, i) => Math.exp(-0.5 * ((i - 12) / 4) ** 2));
    const ks = k.reduce((a, b) => a + b, 0);
    const blur = (src: Float32Array, sx: number, sy: number) => {
      const out = new Float32Array(src.length);
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
        let a = 0;
        for (let j = 0; j < 25; j++) {
          const xx = Math.min(Math.max(x + (j - 12) * sx, 0), 511), yy = Math.min(Math.max(y + (j - 12) * sy, 0), 511);
          a += k[j]! * src[yy * 512 + xx]!;
        }
        out[y * 512 + x] = a / ks;
      }
      return out;
    };
    const soft = blur(blur(raw, 1, 0), 0, 1);
    let sum = 0,
      centreSum = 0;
    for (let x = 50; x < 460; x++) {
      for (let y = 220; y < 292; y++) sum += soft[y * 512 + x]!;
      for (let y = 249; y < 263; y++) centreSum += soft[y * 512 + x]!;
    }
    return {
      ratio: dy / (410 * 159) / (dx / (409 * 160)),
      band: sum / (410 * 72),
      centre: centreSum / (410 * 14),
    };
  }, png.toString('base64'));
  // This pose looks at the galactic centre. Dust off the plane is now
  // sheared along the flow and flattened, so dy > dx (1.24).
  // The ESO/S. Brunier panorama (eso0932a, CC BY 4.0) reprojected to the
  // same field gives 1.02 unblurred, dominated by resolved stars this
  // view still lacks, and 1.21-1.35 once a 4 px blur removes them.
  // Vertical columns give dy < dx; the lower bound is unchanged.
  console.log({ratio,extinction,contrast:centre/band});
  expect(ratio).toBeGreaterThanOrEqual(0.95);
  expect(ratio).toBeLessThanOrEqual(1.3);
  // At this 68 degree field the two strips span ±5.4 and ±1.1
  // degrees. Require an extended foreground as well as a denser
  // midplane. A thin opaque line cannot satisfy the broad median.
  expect(extinction.band).toBeGreaterThan(2);
  expect(extinction.band).toBeLessThan(5);
  expect(extinction.centre).toBeGreaterThan(2 * extinction.band);
  // The displayed lane against a photograph: the mid-plane strip's mean
  // grey over the band's, after the 4 px blur. The ESO/S. Brunier
  // panorama (eso0932a, CC BY 4.0, 6000 x 3000) is equirectangular at
  // 16.67 px/deg with longitude increasing to the left, centred at
  // (l, b) = (3.1, -1.8) deg, not (0, 0): Antares, M8 and M16 all sit
  // +52 px, -30 px from where a (0, 0) centre puts them (the LMC, SMC and
  // M31 within 3 deg). Reprojected gnomonically to this 68 deg, 512 px
  // field toward l = 0 and blurred alike, it reads band 84.7, centre 74.2,
  // contrast 0.877; toward l = -10, -5, +5, +10 it reads 0.868, 0.886,
  // 0.859, 0.807, and moving its centre by 1 deg in b gives 0.877-0.928.
  // The tolerance is that spread (0.07). This replaces the 8-bit strip
  // greys snapshotted from an earlier render (130.3 / 81.7), which depend
  // on exposure and stretch rather than on the sky.
  expect(Math.abs(centre / band - 0.877)).toBeLessThan(0.07);
});

// Looking along the plane from inside the disc, the sheared and stratified
// ISM is flattened: eddies are narrower vertically than along the flow.
// Measure the projected column, independent of stars and exposure.
test('flattens inside-disc dust along the plane, without columns', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 90000});
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  const ratios = await page.evaluate(async () => {
    const viewer = window.__galaxyViewer!;
    viewer.setGuiVisible(false);
    viewer.setPreset('spiral');
    viewer.setCameraMode('fly');
    const width = 480, height = 320, fov = 68;
    const result: Record<string, number> = {};
    // Galactic longitude 0 looks at the centre along -x.
    for (const l of [0, 180, 90, 270]) {
      const c = Math.cos(l * Math.PI / 180), s = Math.sin(l * Math.PI / 180);
      // Rows of R_cam: right, down, back. Level horizon, forward (-c, -s, 0).
      const m = [s, -c, 0, 0, 0, -1, c, s, 0];
      const tr = m[0]! + m[4]! + m[8]!;
      let q: [number, number, number, number];
      if (tr > 0) {
        const k = 2 * Math.sqrt(tr + 1);
        q = [(m[7]! - m[5]!) / k, (m[2]! - m[6]!) / k, (m[3]! - m[1]!) / k, k / 4];
      } else if (m[0]! > m[8]!) {
        const k = 2 * Math.sqrt(1 + m[0]! - m[4]! - m[8]!);
        q = [k / 4, (m[1]! + m[3]!) / k, (m[2]! + m[6]!) / k, (m[7]! - m[5]!) / k];
      } else {
        const k = 2 * Math.sqrt(1 + m[8]! - m[0]! - m[4]!);
        q = [(m[2]! + m[6]!) / k, (m[5]! + m[7]!) / k, k / 4, (m[3]! - m[1]!) / k];
      }
      viewer.setCamera({ flyPos: [1.9, 0, 0.012], flyQuat: q, flyBankRad: 0, fovYDeg: fov });
      for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
      const tau = await viewer.renderSceneLinear({ width, height, stage: 'tauV' });
      // High-pass log column: subtract a 6 px Gaussian to remove the layer.
      const g = Float64Array.from(tau, v => Math.log(Math.max(v, 1e-4)));
      const r = 6, k = Array.from({ length: 6 * r + 1 }, (_, i) => Math.exp(-.5 * ((i - 3 * r) / r) ** 2));
      const norm = k.reduce((a, b) => a + b);
      const blur = (src: Float64Array, dx: number, dy: number) => Float64Array.from(src, (_, i) => {
        const x = i % width, y = (i - x) / width;
        let sum = 0;
        for (let j = 0; j < k.length; j++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx * (j - 3 * r)));
          const yy = Math.min(height - 1, Math.max(0, y + dy * (j - 3 * r)));
          sum += k[j]! * src[yy * width + xx]!;
        }
        return sum / norm;
      });
      const smooth = blur(blur(g, 1, 0), 0, 1);
      const f = 0.5 * height / Math.tan(fov * Math.PI / 360);
      let gx = 0, gy = 0;
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const X = (x + .5 - width / 2) / f, Y = (y + .5 - height / 2) / f;
        const lat = Math.abs(Math.atan2(Y, Math.hypot(1, X))) * 180 / Math.PI;
        if (lat < 3 || lat > 30 || Math.abs(Math.atan(X)) * 180 / Math.PI > 30) continue;
        const h = (i: number) => g[i]! - smooth[i]!;
        const i = y * width + x;
        gx += ((h(i + 1) - h(i - 1)) / 2) ** 2;
        gy += ((h(i + width) - h(i - width)) / 2) ** 2;
      }
      result[l] = gx / gy;
    }
    return result;
  });
  console.log(ratios);
  // aa37aa20 gave 1.10 and 1.06 toward the centre and anticentre:
  // columns as tall as they were wide. Along the flow (l = 90, 270) eddies
  // are seen end-on and the ratio stays near 0.8, as before.
  expect(ratios[0]).toBeLessThan(0.8);
  expect(ratios[180]).toBeLessThan(0.8);
  // Neither columns nor horizontal banding in any direction.
  for (const ratio of Object.values(ratios)) {
    expect(ratio).toBeGreaterThan(0.35);
    expect(ratio).toBeLessThan(1);
  }
});

// Keep the RGBA8 bake regression independent of the removed raster path.
// The live march uses the per-band field exercised by dust-gamer.spec.ts.
test('preserves mean dust density across the detector footprints', async ({ page }) => {
  const read = (name: string) =>
    readFileSync(new URL('../src/' + name + '.wgsl', import.meta.url), 'utf8');
  const probe = readFileSync(new URL('./fixtures/turbulence-probe.wgsl', import.meta.url), 'utf8');
  await page.route('**/dust-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Dust</title>' }),
  );
  await page.goto('/dust-test');
  const profiles = await page.evaluate(
    async ([bake, shader]) => {
      const dev = await (await navigator.gpu.requestAdapter())!.requestDevice();
      const texture = dev
        .createTexture({
          size: [128, 128, 128],
          dimension: '3d',
          format: 'rgba8unorm',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        })
        .createView();
      const sampler = dev.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
      });
      const size = 524288 * 4;
      const out = dev.createBuffer({
        size,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
      const dest = dev.createBuffer({
        size,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      const enc = dev.createCommandEncoder();
      async function dispatch(
        code: string,
        resources: GPUBindingResource[],
        x: number,
        y = 1,
        z = 1,
      ) {
        const pipeline = await dev.createComputePipelineAsync({
          layout: 'auto',
          compute: { module: dev.createShaderModule({ code }), entryPoint: 'main' },
        });
        const pass = enc.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(
          0,
          dev.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: resources.map((resource, binding) => ({ resource, binding })),
          }),
        );
        pass.dispatchWorkgroups(x, y, z);
        pass.end();
      }
      await dispatch(bake, [texture], 32, 32, 32);
      await dispatch(
        `
        @group(0) @binding(0) var t_turb3d: texture_3d<f32>;
        @group(0) @binding(1) var s_turb3d: sampler;
        @group(0) @binding(2) var<storage, read_write> result: array<f32>;
        ${shader}

        @compute @workgroup_size(64)
        fn main(@builtin(global_invocation_id) id: vec3u) {
          let i = id.x % 65536u;
          let phase = fract(vec3f(0.75487766, 0.56984029, 0.438579) * f32(i + 1u)) * 6.28 - 3.14;
          let pixels = array<f32, 8>(0.00005, 0.00022, 0.00045, 0.00064, 0.00081, 0.00098, 0.00115, 0.004);
          result[id.x] = dust_sample(vec3f(0.014, 0.05, 0.002), phase, pixels[id.x / 65536u], 1.38);
        }`,
        [texture, sampler, { buffer: out }],
        8192,
      );
      enc.copyBufferToBuffer(out, 0, dest, 0, size);
      dev.queue.submit([enc.finish()]);
      await dest.mapAsync(GPUMapMode.READ);
      const arr = new Float32Array(dest.getMappedRange());
      return Array.from({ length: 8 }, (_, j) => {
        const a = arr.slice(65536 * j, 65536 * (j + 1)).sort();

        const logs = a.map(Math.log);
        const centre = logs.reduce((x, y) => x + y) / a.length;
        return {
          mean: a.reduce((x, y) => x + y) / a.length,
          sigmaLn: Math.sqrt(logs.reduce((v, x) => v + (x - centre) ** 2, 0) / a.length),
        };
      });
    },
    [read('engine/volume/shaders/bake-turbulence-3d'), probe] as const,
  );
  for (const profile of profiles) {
    expect(Math.abs(profile.mean - 1)).toBeLessThan(0.025);
    expect(profile.sigmaLn).toBeLessThanOrEqual(1);
    // Keep a resolved residual at every band transition.
    expect(profile.sigmaLn).toBeGreaterThan(0.85);
  }
});

// The owner's "cliff" (iPhone, aa37aa2): zoomed in from inside the disc
// toward the centre, the lit lane edge broke into a jagged one-pixel step
// to black. A column rises steeply but continuously into the lane, so the
// displayed brightness and colour may change per pixel only as fast as the
// column allows. Measure both along every image column and compare each
// one-pixel step with the column step at the same place.
test('keeps the lane edge toward the centre as continuous as its column', async ({ page }) => {
  test.setTimeout(120000);
  const width = 480, height = 320;
  await page.setViewportSize({ width, height });
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 90000});
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  const views: Record<string, unknown> = {};
  for (const [name, l, fov] of [['centre', 0, 10], ['centre-wide', 0, 20], ['anticentre', 180, 10]] as const) {
    const tau = await page.evaluate(async ({ l, fov, width, height }) => {
      const viewer = window.__galaxyViewer!;
      viewer.setGuiVisible(false);
      viewer.setPreset('spiral');
      viewer.setObs({ autoExposure: false, exposureProgram: 'Auto', freezeDetectorNoise: true, motionBlurStrength: 0 });
      viewer.setCameraMode('fly');
      // Rows of R_cam: right, down, back. Level horizon, forward (-c, -s, 0).
      const c = Math.cos(l * Math.PI / 180), s = Math.sin(l * Math.PI / 180);
      const m = [s, -c, 0, 0, 0, -1, c, s, 0];
      const tr = m[0]! + m[4]! + m[8]!;
      let q: [number, number, number, number];
      if (tr > 0) {
        const k = 2 * Math.sqrt(tr + 1);
        q = [(m[7]! - m[5]!) / k, (m[2]! - m[6]!) / k, (m[3]! - m[1]!) / k, k / 4];
      } else if (m[0]! > m[8]!) {
        const k = 2 * Math.sqrt(1 + m[0]! - m[4]! - m[8]!);
        q = [k / 4, (m[1]! + m[3]!) / k, (m[2]! + m[6]!) / k, (m[7]! - m[5]!) / k];
      } else {
        const k = 2 * Math.sqrt(1 + m[8]! - m[0]! - m[4]!);
        q = [(m[2]! + m[6]!) / k, (m[5]! + m[7]!) / k, k / 4, (m[3]! - m[1]!) / k];
      }
      // Near the Sun's radius, just above the mid-plane.
      viewer.setCamera({ flyPos: [2.7, 0, 0.012], flyQuat: q, flyBankRad: 0, fovYDeg: fov });
      for (let i = 0; i < 40; i++) await new Promise(requestAnimationFrame);
      await window.__galaxyRenderer!.waitForGpuIdle();
      return viewer.renderSceneLinear({ width, height, stage: 'tauV' });
    }, { l, fov, width, height });
    await page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      // The readback re-sized the march; let the display's running mean hold.
      for (let i = 0; i < 120 && window.__galaxyRenderer!.dustAccumulating; i++) await new Promise(requestAnimationFrame);
      await window.__galaxyRenderer!.waitForGpuIdle();
    });
    const png = await page.locator('#galaxy-canvas').screenshot();
    if (process.env.ALMAGEST_CLIFF_DUMP) {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(`${process.env.ALMAGEST_CLIFF_DUMP}/${name}.png`, png);
      writeFileSync(`${process.env.ALMAGEST_CLIFF_DUMP}/${name}.tau.json`, JSON.stringify(tau));
    }
    views[name] = await page.evaluate(async ({ data, tau, width, height }) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
      ctx.drawImage(image, 0, 0, width, height);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const linear = (v: number) => {
        const x = v / 255;
        return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
      };
      // Floor at a few display codes so detector black does not dominate.
      const floor = linear(4);
      const lum = new Float64Array(width * height), hue = new Float64Array(width * height);
      for (let i = 0; i < width * height; i++) {
        const r = linear(rgba[4 * i]!) + floor, g = linear(rgba[4 * i + 1]!) + floor, b = linear(rgba[4 * i + 2]!) + floor;
        lum[i] = Math.log(.2126 * r + .7152 * g + .0722 * b);
        hue[i] = Math.log(r / b);
      }
      // An eleven-pixel horizontal median removes stars, whose halo
      // spans up to nine pixels at this scale, and keeps any step that
      // runs along the lane.
      const median = (src: ArrayLike<number>) => Float64Array.from({ length: width * height }, (_, i) => {
        const x = i % width;
        const w: number[] = [];
        for (let d = -5; d <= 5; d++) w.push(src[i + Math.min(width - 1 - x, Math.max(-x, d))]!);
        return w.sort((a, b) => a - b)[5]!;
      });
      const L = median(lum), H = median(hue), T = median(tau);
      // A background seen through the column changes by at most d(tau) in
      // log brightness, and by about half that in log(R/B) (Cardelli et al.
      // 1989, A_B - A_R = 0.56 A_V). Resolved dust texture adds a little.
      // The readback stops once its clearest band reaches T = 1.5e-3,
      // near tau_V = 7.4, so deeper columns are censored. Compare only
      // measured columns. The aa37aa2 cliff lay at tau_V 5.4 to 7.5.
      let cliffs = 0, worst = 0, worstHue = 0, columns = 0;
      for (let x = 24; x < width - 24; x++) {
        let cliff = false;
        columns++;
        for (let y = 8; y < height - 9; y++) {
          const i = y * width + x;
          if (Math.max(T[i]!, T[i + width]!) >= 7) continue;
          const dtau = Math.abs(T[i + width]! - T[i]!);
          const dl = Math.abs(L[i + width]! - L[i]!) - 1.2 * dtau;
          const dh = Math.abs(H[i + width]! - H[i]!) - .6 * dtau;
          worst = Math.max(worst, dl);
          worstHue = Math.max(worstHue, dh);
          if (dl > .35 || dh > .2) cliff = true;
        }
        if (cliff) cliffs++;
      }
      return { cliffColumns: cliffs / columns, worst, worstHue };
    }, { data: png.toString('base64'), tau, width, height });
  }
  console.log(JSON.stringify(views));
  for (const view of Object.values(views) as { cliffColumns: number }[]) {
    expect(view.cliffColumns).toBeLessThan(.02);
  }
});

// A device whose submit budget takes one dust march a frame (forced here by
// a tiny budget, which also cuts each march into row bands) shows the
// running mean after every march. Each texel rotates its jitter by its place
// in a 2 x 2 tile, so a mean of some of the 16 frames differs per tile
// parity: shown raw, it drew a period-2 lattice that crawled for a second or
// more after each camera stop at native size. Bands must not change the march.
test('shows a partial dust mean without a lattice, and bands leave the march unchanged', async ({ browser }) => {
  test.setTimeout(240000);
  const width = 640, height = 480;
  const open = async (budgetMs: number) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`/?scenario=spiral&submitBudgetMs=${budgetMs}`);
    await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 90000 });
    await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
    await page.evaluate(() => {
      const viewer = window.__galaxyViewer!;
      viewer.setGuiVisible(false);
      viewer.setPreset('spiral');
      viewer.setObs({ autoExposure: false, freezeDetectorNoise: true, motionBlurStrength: 0 });
      viewer.setCameraMode('fly');
      // Inside the disc toward the centre, level horizon.
      viewer.setCamera({ flyPos: [1.9, 0, 0.012], flyQuat: [.5, -.5, .5, .5], flyBankRad: 0, fovYDeg: 68 });
    });
    return page;
  };
  const tauV = (page: Page) => page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
    return Array.from(await window.__galaxyViewer!.renderSceneLinear({ width: 320, height: 240, stage: 'tauV' }));
  });

  const banded = await open(2);
  const bandedTau = await tauV(banded);
  // The displayed frame after a few marches of the running mean, and the
  // converged one, each read in the task that drew it.
  const frames = await banded.evaluate(async () => {
    const viewer = window.__galaxyViewer!;
    const owner = window.__galaxyRenderer as unknown as {
      render: (...args: unknown[]) => unknown;
      resources: { dustVolume: { accFrames: number; bandCount: number } };
    };
    for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
    const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true })!;
    const shots: Record<string, Uint8ClampedArray> = {};
    const plan: number[] = [];
    const render = owner.render;
    owner.render = function (...args: unknown[]) {
      const result = render.apply(this, args);
      const dv = owner.resources.dustVolume;
      const key = dv.accFrames === 16 ? 'converged' : dv.accFrames >= 3 && dv.accFrames <= 6 ? 'partial' : '';
      if (key && !shots[key]) {
        copy.drawImage(canvas, 0, 0);
        shots[key] = copy.getImageData(0, 0, canvas.width, canvas.height).data;
        plan.push(dv.accFrames, dv.bandCount);
      }
      return result;
    };
    // A small step restarts the mean; then hold until it converges.
    const camera = viewer.getState().camera;
    viewer.setCamera({ flyPos: [camera.flyPos![0] - 1e-3, camera.flyPos![1], camera.flyPos![2]] });
    for (let i = 0; i < 600 && !shots.converged; i++) await new Promise(requestAnimationFrame);
    owner.render = render;
    // Second difference of 2 x 2 block means (one march texel) along x and
    // y; the median keeps stars out. A period-2 texel lattice raises it.
    const lattice = (px: Uint8ClampedArray) => {
      const w = canvas.width, h = canvas.height, tw = w >> 1, th = h >> 1;
      const t = new Float64Array(tw * th);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
        let s = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const i = 4 * ((2 * y + dy!) * w + 2 * x + dx!);
          s += .2126 * px[i]! + .7152 * px[i + 1]! + .0722 * px[i + 2]!;
        }
        t[y * tw + x] = s / 4;
      }
      const d: number[] = [];
      for (let y = 1; y < th - 1; y++) for (let x = 1; x < tw - 1; x++) {
        const c = t[y * tw + x]!;
        d.push(Math.abs(2 * c - t[y * tw + x - 1]! - t[y * tw + x + 1]!) + Math.abs(2 * c - t[(y - 1) * tw + x]! - t[(y + 1) * tw + x]!));
      }
      d.sort((a, b) => a - b);
      return d[d.length >> 1]!;
    };
    return { plan, partial: shots.partial ? lattice(shots.partial) : -1, converged: shots.converged ? lattice(shots.converged) : -1 };
  });
  console.log(JSON.stringify(frames));
  // Partial and converged frames were read, the partial one through bands.
  expect(frames.plan.length).toBe(4);
  expect(frames.plan[1]).toBeGreaterThan(1);
  expect(frames.partial).toBeGreaterThan(0);
  // 04709c13 read 1.24 times the converged frame; the tent-shown mean 0.94.
  expect(frames.partial).toBeLessThan(1.1 * frames.converged);

  await banded.close();
  const whole = await open(100000);
  const wholeTau = await tauV(whole);
  await whole.close();
  // The converged march is the same, bit for bit, whatever the banding.
  expect(bandedTau.length).toBe(wholeTau.length);
  let differ = 0;
  for (let i = 0; i < wholeTau.length; i++) if (!Object.is(bandedTau[i], wholeTau[i])) differ++;
  expect(differ).toBe(0);
});
