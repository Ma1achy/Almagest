import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('renders a bright S5 star field without directional dust streaks', async ({ page }) => {
  await page.setViewportSize({ width: 512, height: 512 });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__galaxyViewer);
  await page.evaluate(async () => {
    // Match the golden fly camera, including the near cut through local dust.
    const viewer = window.__galaxyViewer!;
    viewer.setGuiVisible(false);
    viewer.setPreset('spiral');
    viewer.setParams({ seed: 628 });
    viewer.setObs({
      autoExposure: false,
      exposureScale: 0.2,
      displayGainMult: 1,
      motionBlurStrength: 0,
    });
    viewer.setCameraMode('fly');
    viewer.setCamera({
      flyPos: [1.88, -0.36, 0.018],
      flyQuat: [-0.5424252, -0.4484119, -0.4526484, 0.54755],
      fovYDeg: 68,
      nearClip: 0.012,
    });
    for (let i = 0; i < 60; i++) await new Promise(requestAnimationFrame);
  });
  // Read the composited display. A projected column misses the bright
  // background stars and the effect of the optical transfer function.
  const png = await page.locator('#galaxy-canvas').screenshot();
  const { ratio, band } = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const ctx = new OffscreenCanvas(512, 512).getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 512, 512).data;
    const grey = (x: number, y: number) => {
      const i = (y * 512 + x) * 4;
      return (pixels[i]! + pixels[i + 1]! + pixels[i + 2]!) / 3;
    };
    let dx = 0,
      dy = 0,
      sum = 0;
    for (let x = 50; x < 460; x++) {
      for (let y = 40; y < 200; y++) {
        if (x > 50) dx += Math.abs(grey(x, y) - grey(x - 1, y));
        if (y > 40) dy += Math.abs(grey(x, y) - grey(x, y - 1));
      }
      for (let y = 220; y < 292; y++) sum += grey(x, y);
    }
    return { ratio: dy / (410 * 159) / (dx / (409 * 160)), band: sum / (410 * 72) };
  }, png.toString('base64'));
  expect(ratio).toBeGreaterThanOrEqual(0.95);
  expect(ratio).toBeLessThanOrEqual(1.1);
  // Anchor mean 97.34. Leave headroom for device and screenshot variation.
  expect(band).toBeGreaterThan(95);
});

// Use the same filtered RGBA8 volume as the renderer. A synthetic noise
// distribution cannot test the normalisation of the baked ridges.
test('preserves mean dust density across the detector footprints', async ({ page }) => {
  const read = (name: string) =>
    readFileSync(new URL('../src/shaders/photometric/' + name + '.wgsl', import.meta.url), 'utf8');
  const raster = read('tile-radiative-raster');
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
          result[id.x] = dust_chord(vec3f(0.14, 0, 0.2), vec3f(0, 1, 0),
            vec3f(0.1, 0.05, 0.01), phase, 1.38, pixels[id.x / 65536u]);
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

        return { mean: a.reduce((x, y) => x + y) / a.length, low: a[6553]!, high: a[64880]! };
      });
    },
    [read('bake-turbulence-3d'), raster.slice(raster.indexOf('fn dust_texture'))] as const,
  );
  for (const profile of profiles) {
    expect(Math.abs(profile.mean - 1)).toBeLessThan(0.08);
    expect(profile.low).toBeLessThan(0.15);
    expect(profile.high).toBeGreaterThan(4);
  }
});
