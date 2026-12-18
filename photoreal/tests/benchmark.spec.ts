import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {validateReport,type BenchmarkReport} from '../src/bench/schema';

const ready = () => Boolean(window.__galaxyViewer?.getState().lastTelemetry);

test('benchmark short suite downloads a valid report',async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('./?benchmark=short');
  await page.waitForFunction(ready,null,{timeout:90000});
  await expect(page.locator('#benchmark-dialog')).toBeVisible();
  await expect(page.locator('#benchmark-suite')).toHaveValue('short');
  await page.locator('#benchmark-start').click();
  // The GUI is hidden while the runs draw, and only the progress pill shows.
  await expect(page.locator('#viewport-root')).toHaveClass(/ui-cinema-hidden/);
  await expect(page.locator('#benchmark-cancel')).toBeVisible();
  const finish=page.locator('#benchmark-download');
  await finish.waitFor({timeout:270000});
  await expect(page.locator('#viewport-root')).not.toHaveClass(/ui-cinema-hidden/);
  const [download]=await Promise.all([page.waitForEvent('download'),finish.click()]);
  expect(download.suggestedFilename()).toMatch(/^rosse-benchmark-short-.*\.json$/);
  const report=JSON.parse(readFileSync(await download.path(),'utf8')) as BenchmarkReport;
  expect(validateReport(report)).toEqual([]);
  expect(report.completed).toBe(true);
  expect(report.suite).toBe('short');
  expect(report.runs.map(r=>r.id)).toEqual(['i60/survey/dpr1','i60/film/dpr1']);
  expect(report.errors).toEqual([]);
  const webgpu=report.device.backend==='webgpu';
  for (const run of report.runs) {
    expect(run.status).toBe('ok');
    expect(run.phases.flight!.rendered).toBeGreaterThan(0);
    if (webgpu && report.device.timestampQuery) expect(run.phases.flight!.gpu.coverage).toBeGreaterThan(0);
    expect(run.phases.hold?.fps ?? null).toBeNull();
  }
  // The gate judges the survey flight at DPR 1; this suite covers one outside scene.
  const gate=report.summary.gate;
  expect(gate.scenes.i60).toMatchObject({status:'ok',group:'outside'});
  expect(gate.scenes.i60!.frames).toBeGreaterThan(0);
  expect(gate.groups.outside!.missing).toEqual(['close','edge','face']);
  if (webgpu && report.device.timestampQuery) {
    const film=report.runs[1]!.phases.flight!.gpu.passes!;
    expect(film.film.p50).toBeGreaterThan(0);
    expect(report.profilingOverhead).not.toBeNull();
  }
  // The benchmark hands the frame loop back and stops timing the GPU.
  const after=await page.evaluate(()=>({profiling:window.__galaxyRenderer!.profiling,
    running:window.__galaxyBenchmark!.running}));
  expect(after).toEqual({profiling:false,running:false});
  expect(errors).toEqual([]);
  console.log(JSON.stringify({device:report.device.adapter,backend:report.device.backend,
    timestampQuery:report.device.timestampQuery,summary:report.summary,overhead:report.profilingOverhead?.delta}));
});

test('timestamps run only while the Performance panel is visible',async({page})=>{
  test.setTimeout(120000);
  await page.goto('./');
  await page.waitForFunction(()=>window.__galaxyRenderer?.gpu.frames,null,{timeout:90000});
  const state=()=>page.evaluate(()=>({profiling:window.__galaxyRenderer!.profiling,
    timings:window.__galaxyRenderer!.lastGpuPassTimings ?? null,
    feature:Boolean(window.__galaxyRenderer!.device?.features.has('timestamp-query'))}));
  const before=await state();
  expect(before.profiling).toBe(false);
  expect(before.timings).toBeNull();
  await page.locator('[data-panel="analysis"]').click();
  await expect(page.locator('#performance-panel')).toBeVisible();
  await expect(page.locator('#btn-benchmark')).toBeVisible();
  expect((await state()).profiling).toBe(true);
  if (before.feature) {
    await page.evaluate(()=>window.__galaxyViewer!.setContinuousRender(true));
    await page.waitForFunction(()=>window.__galaxyRenderer!.lastGpuPassTimings,null,{timeout:30000});
    await page.evaluate(()=>window.__galaxyViewer!.setContinuousRender(false));
  }
  await page.locator('[data-panel="galaxy"]').click();
  expect((await state()).profiling).toBe(false);
});
