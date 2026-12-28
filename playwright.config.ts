import { defineConfig, devices } from '@playwright/test';
import { chipOptions } from './tools/cli/browser/soft-browser.mjs';

export default defineConfig({
  testDir: './tests',
  testMatch: ['page.spec.ts', 'gas-maps.spec.ts', 'noise-origin.spec.ts'],
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.ALMAGEST_TEST_URL,
  },
  projects: [
    {name:'desktop',use:{
        viewport: { width: 1280, height: 860 },
        launchOptions: chipOptions(['--enable-gpu-rasterization']),
      }},
    { name: 'desktop WebKit', testMatch: ['page.spec.ts'], grep: /@page-start/, use: { browserName: 'webkit' } },
    { name: 'iPhone WebKit', testMatch: ['page.spec.ts'], grep: /@page-start/, use: { ...devices['iPhone 13'], browserName: 'webkit' } },
  ],
  globalSetup: './tools/cli/browser/test-preview.mjs',
});
