import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {validateReport,type BenchmarkReport} from '../src/bench/schema';

const ready = () => Boolean(window.__galaxyViewer?.getState().lastTelemetry);

test('benchmark short suite downloads a valid report',async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  // The GPU-time guard would skip native on the iPhone profile; the memory budget still applies.
  await page.goto('./?benchmark=short&benchMaxGpuMs=0');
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
  expect(report.runs.map(r=>r.id)).toEqual(['i60/survey/dpr1','i60/survey/native','i60/film/dpr1']);
  expect(report.errors).toEqual([]);
  const webgpu=report.device.backend==='webgpu';
  // A DPR 1 page skips native as a duplicate; a high-DPR page runs it after calibrating canvas memory.
  const native=report.runs[1]!;
  if (report.device.devicePixelRatio===1) expect(native.reason).toMatch(/devicePixelRatio is 1/);
  else {
    expect(native.status,native.reason ?? '').toBe('ok');
    expect(native.actual!.width).toBeGreaterThan(report.runs[0]!.actual!.width);
    if (webgpu) expect(report.memoryBudget.perPixelBytes).not.toBeNull();
  }
  for (const run of report.runs.filter(r=>r.status!=='skipped')) {
    expect(run.status).toBe('ok');
    expect(run.phases.flight!.rendered).toBeGreaterThan(0);
    if (webgpu && report.device.timestampQuery) expect(run.phases.flight!.gpu.coverage).toBeGreaterThan(0);
    expect(run.phases.hold?.fps ?? null).toBeNull();
  }
  // The gate judges the survey flight at native size, DPR 1 as a second line; this suite covers one outside scene.
  for (const gate of [report.summary.gate,report.summary.gateDpr1]) {
    expect(gate.scenes.i60).toMatchObject({status:'ok',group:'outside'});
    expect(gate.scenes.i60!.frames).toBeGreaterThan(0);
    expect(gate.groups.outside!.missing).toEqual(['close','edge','face']);
  }
  expect([report.summary.gate.canvas,report.summary.gateDpr1.canvas]).toEqual(['native','dpr1']);
  if (webgpu && report.device.timestampQuery) {
    const film=report.runs[2]!.phases.flight!.gpu.passes!;
    // Short flights on WebKit can time fewer than half their film frames; one is enough to show the slot works.
    expect(film.film.max).toBeGreaterThan(0);
    expect(report.profilingOverhead).not.toBeNull();
  }
  // The benchmark hands the frame loop back and stops timing the GPU.
  const after=await page.evaluate(()=>({profiling:window.__galaxyRenderer!.profiling,
    running:window.__galaxyBenchmark!.running}));
  expect(after).toEqual({profiling:false,running:false});
  expect(errors).toEqual([]);
  console.log(JSON.stringify({memoryBudget:report.memoryBudget,native:[native.status,native.reason,native.actual,native.peakTrackedBytes],
    device:report.device.adapter,backend:report.device.backend,
    timestampQuery:report.device.timestampQuery,summary:report.summary,overhead:report.profilingOverhead?.delta}));
});

test('benchmark short suite survives a device the page cannot get back',async({page})=>{
  test.setTimeout(420000);
  // Lose the device mid-flight and refuse every new adapter, as Safari on iOS
  // does after a loss. The page reloads and resumes from the next run.
  await page.goto('./?benchmark=short&gpuDebug&benchRecoveryMs=3000');
  await page.waitForFunction(ready,null,{timeout:90000});
  await page.locator('#benchmark-start').click();
  await page.waitForFunction(()=>document.querySelector('.benchmark-progress span')?.textContent?.includes('dpr1 · flight'),
    null,{timeout:120000});
  await page.evaluate(()=>window.__gpuFault!('adapter'));
  const finish=page.locator('#benchmark-download');
  await finish.waitFor({timeout:360000});
  const [download]=await Promise.all([page.waitForEvent('download'),finish.click()]);
  const report=JSON.parse(readFileSync(await download.path(),'utf8')) as BenchmarkReport;
  expect(validateReport(report)).toEqual([]);
  expect(report.reloads).toBe(1);
  // A survey loss at DPR 1 rules out survey on the larger canvas (or DPR 1 makes it a duplicate).
  expect(report.runs.map(r=>r.status)).toEqual(['failed','skipped','ok']);
  expect(report.runs[0]!.reason).toMatch(/^device lost/);
  const kinds=report.deviceEvents.map(e=>e.kind);
  expect(kinds).toEqual(expect.arrayContaining(['lost','unavailable','reload','resumed']));
  expect(kinds.indexOf('lost')).toBeLessThan(kinds.indexOf('reload'));
  expect(report.completed).toBe(true);
  expect(report.aborted).toBeNull();
  expect(await page.evaluate(()=>sessionStorage.getItem('rosse.benchmark.checkpoint'))).toBeNull();
  console.log(JSON.stringify({events:report.deviceEvents,runs:report.runs.map(r=>[r.id,r.status,r.reason])}));
});

test('benchmark resumes after a real loss when no adapter comes back',async({page})=>{
  test.setTimeout(420000);
  // A real device loss (destroy) with every later adapter request refused, as
  // WebKit does: the runner ends at once (no recovery wait), the page reloads
  // with the suite's checkpoint and continues. The stub does not survive the reload.
  await page.goto('./?benchmark=short&benchScenes=i60&benchOptics=survey');
  await page.waitForFunction(ready,null,{timeout:90000});
  await page.locator('#benchmark-start').click();
  await page.waitForFunction(()=>document.querySelector('.benchmark-progress span')?.textContent?.includes('dpr1 · flight'),
    null,{timeout:120000});
  const lostAt=Date.now();
  await page.evaluate(()=>{
    navigator.gpu.requestAdapter=()=>Promise.resolve(null);
    window.__galaxyRenderer!.device!.destroy();
  });
  const finish=page.locator('#benchmark-download');
  await finish.waitFor({timeout:360000});
  const [download]=await Promise.all([page.waitForEvent('download'),finish.click()]);
  const report=JSON.parse(readFileSync(await download.path(),'utf8')) as BenchmarkReport;
  expect(validateReport(report)).toEqual([]);
  expect(report.reloads).toBe(1);
  expect(report.runs[0]!.status).toBe('failed');
  expect(report.runs[0]!.reason).toMatch(/^device lost/);
  const kinds=report.deviceEvents.map(e=>e.kind);
  expect(kinds).toEqual(expect.arrayContaining(['lost','unavailable','reload','resumed']));
  // The loss event names what ended the device (the destroy, or a profiling map it
  // broke first), not the refused reconnect after it.
  expect(report.deviceEvents.find(e=>e.kind==='lost')!.reason).not.toMatch(/No graphics adapter/);
  const unavailable=report.deviceEvents.find(e=>e.kind==='unavailable')!;
  expect(unavailable.reason).toMatch(/refuses a new graphics adapter/);
  // Ended at once, not after the 20 s recovery wait.
  const lost=report.deviceEvents.find(e=>e.kind==='lost')!;
  expect(unavailable.t-lost.t).toBeLessThan(10000);
  expect(report.completed).toBe(true);
  expect(report.aborted).toBeNull();
  // The device record is the one read before the loss.
  expect(report.device.backend).toBe('webgpu');
  console.log(JSON.stringify({ms:Date.now()-lostAt,events:report.deviceEvents,runs:report.runs.map(r=>[r.id,r.status,r.reason,r.limit?.kind])}));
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
