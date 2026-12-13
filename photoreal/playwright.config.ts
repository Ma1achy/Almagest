import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: ['dust.spec.ts', 'device-loss.spec.ts', 'webgpu-parity.spec.ts', 'viewer-inspector.spec.ts', 'observe.spec.ts', 'field.spec.ts', 'stellar.spec.ts'],
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4173',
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
    {name:'iPhone WebKit',testMatch:['observe.spec.ts','field.spec.ts', 'stellar.spec.ts'],grep:/switch devices|deep field on each survey|inside-disc speckle/,
      use:{...devices['iPhone 13'],browserName:'webkit'}},
  ],
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
