import { expect, test } from '@playwright/test';
import { build } from 'vite';

test('GPU gas maps match both CPU planes, including blended arms and named clouds', async ({ page }) => {
  test.setTimeout(120000);
  // Bundle the actual producer independently of the viewer/march. Serve on
  // the preview origin for WebGPU without starting another renderer.
  const result = await build({ configFile: false, logLevel: 'error',
    build: { write: false, target: 'es2022',
      lib: { entry: 'tests/gas-map-probe.ts', name: 'gasProbe', formats: ['iife'] } } });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!bundle || !('output' in bundle)) throw new Error('Expected one probe bundle');
  await page.route('**/gas-map-probe', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/gas-map-probe');
  await page.addScriptTag({ content: bundle.output[0].code });
  const { rows, ...cold } = await page.evaluate(() => (window as unknown as {gasProbe: typeof import('./gas-map-probe')}).gasProbe.measure());
  console.log(cold);
  expect(cold.previewError).toBeLessThan(.001);
  console.table(rows);
  for (const row of rows) {
    expect(row.mapError).toBeLessThan(.001);
    expect(row.auxError).toBeLessThan(.001);
  }
});
