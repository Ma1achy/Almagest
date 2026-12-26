import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {validateReport,type BenchmarkReport} from '../src/app/bench/schema';

const ready = () => Boolean(window.__galaxyViewer?.getState().lastTelemetry);

test('benchmark short suite downloads a valid report',async({page})=>{
  test.setTimeout(300000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  // The GPU-time guard would skip native on the iPhone profile; the memory budget still applies.
  await page.goto('./?benchmark=short&benchMaxGpuMs=0');
  await page.waitForFunction(ready,null,{timeout:90000});
  // While it runs only its bar and Stop are on the screen.
  await expect(page.locator('[data-id=stop]')).toBeVisible();
  expect(await page.locator('#hands button').count()).toBe(1);
  const download=await page.waitForEvent('download',{timeout:270000});
  expect(download.suggestedFilename()).toMatch(/^almagest-benchmark-short-.*\.json$/);
  const report=JSON.parse(readFileSync(await download.path(),'utf8')) as BenchmarkReport;
  expect(validateReport(report)).toEqual([]);
  expect(report.completed).toBe(true);
  expect(report.suite).toBe('short');
  expect(report.runs.map(r=>r.id)).toEqual(['galaxy/survey/dpr1','galaxy/survey/native','galaxy/film/dpr1']);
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
  // The gate judges the survey flight at native size, DPR 1 as a second line; this suite covers one galaxy place.
  for (const gate of [report.summary.gate,report.summary.gateDpr1]) {
    expect(gate.scenes.galaxy).toMatchObject({status:'ok',group:'galaxy'});
    expect(gate.scenes.galaxy!.frames).toBeGreaterThan(0);
    expect(gate.groups.galaxy!.missing).toEqual(['disc']);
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
  await page.waitForFunction(()=>window.__interface?.digicam.running?.stage?.includes('dpr1 · flight'),null,{timeout:120000});
  await page.evaluate(()=>window.__gpuFault!('adapter'));
  const download=await page.waitForEvent('download',{timeout:360000});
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
  expect(await page.evaluate(()=>sessionStorage.getItem('almagest.benchmark.checkpoint'))).toBeNull();
  console.log(JSON.stringify({events:report.deviceEvents,runs:report.runs.map(r=>[r.id,r.status,r.reason])}));
});

test('benchmark resumes after a real loss when no adapter comes back',async({page})=>{
  test.setTimeout(420000);
  // A real device loss (destroy) with every later adapter request refused, as
  // WebKit does: the runner ends at once (no recovery wait), the page reloads
  // with the suite's checkpoint and continues. The stub does not survive the reload.
  await page.goto('./?benchmark=short&benchScenes=galaxy&benchOptics=survey');
  await page.waitForFunction(ready,null,{timeout:90000});
  await page.waitForFunction(()=>window.__interface?.digicam.running?.stage?.includes('dpr1 · flight'),null,{timeout:120000});
  const lostAt=Date.now();
  await page.evaluate(()=>{
    navigator.gpu.requestAdapter=()=>Promise.resolve(null);
    window.__galaxyRenderer!.device!.destroy();
  });
  const download=await page.waitForEvent('download',{timeout:360000});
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

test('timestamps run only while their numbers are on screen',async({page})=>{
  test.setTimeout(120000);
  await page.goto('./');
  await page.waitForFunction(()=>window.__galaxyRenderer?.gpu.frames && window.__interface?.digicam.engine,null,{timeout:90000});
  const profiling=()=>page.evaluate(()=>window.__galaxyRenderer!.profiling);
  expect(await profiling()).toBe(false);
  await page.evaluate(()=>{ const {digicam}=window.__interface!; digicam.act('settings'); digicam.tab(0,4); });
  await expect.poll(profiling).toBe(true);
  await page.evaluate(()=>window.__interface!.digicam.tab(0,0));
  await expect.poll(profiling).toBe(false);
});
