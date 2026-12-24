import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: ['psf-validate.spec.ts', 'gas-maps.spec.ts', 'dust.spec.ts', 'device-loss.spec.ts', 'webgpu-parity.spec.ts', 'viewer-inspector.spec.ts', 'observe.spec.ts', 'field.spec.ts', 'stellar.spec.ts', 'ism.spec.ts', 'milky-way.spec.ts', 'film-bag.spec.ts', 'dust-gamer.spec.ts', 'noise-origin.spec.ts', 'aim.spec.ts', 'neb-fields.spec.ts', 'benchmark.spec.ts'],
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.ROSSE_TEST_URL,
  },
  projects: [
    {name:'Safari',testMatch:['safari.spec.ts']},
    {name:'desktop',use:{
        channel: 'chrome',
        headless: true,
        viewport: { width: 1280, height: 860 },
        launchOptions: {
          args: [
            '--enable-unsafe-webgpu',
            '--use-angle=metal',
            '--ignore-gpu-blocklist',
            '--enable-gpu-rasterization',
          ],
        },
      }},
    {name:'iPhone WebKit',testMatch:['observe.spec.ts','field.spec.ts', 'stellar.spec.ts', 'milky-way.spec.ts', 'film-bag.spec.ts', 'benchmark.spec.ts'],grep:/switch devices|deep field on each survey|inside-disc speckle|film camera bag|benchmark short suite/,
      use:{...devices['iPhone 13'],browserName:'webkit'}},
  ],
  globalSetup: './tools/test-preview.mjs',
});
