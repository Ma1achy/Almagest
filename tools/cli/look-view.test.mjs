import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { lookJobs, MAX_PARALLEL_VIEWS, planLookJobs, VIEW_TIMEOUT_MINUTES } from './batch.mjs';
import { createProgramLog, PROGRAM_PREFIX } from './look-programs.mjs';
import { openingUrl, parseViewArgs, runLookView, viewSteps } from './look-view.mjs';
import { findShot } from './session/shots.mjs';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const tempDir = () => { const dir = mkdtempSync(join(tmpdir(), 'look-view-')); dirs.push(dir); return dir; };

it('turns look.json into matrix jobs with bounds and rejects invalid lists with named faults', () => {
  const fromArray = lookJobs([
    { place: 'moon-globe', size: '480x300', seconds: 600, picture: 'moon.png' },
    { place: 'sun-close' },
  ]);
  expect(fromArray.ok).toBe(true);
  expect(fromArray.value).toMatchObject({
    driver: 'lavapipe',
    maxParallel: MAX_PARALLEL_VIEWS,
    timeoutMinutes: VIEW_TIMEOUT_MINUTES,
    jobs: [
      { name: 'moon', place: 'moon-globe', size: '480x300', seconds: 600, picture: 'moon.png', driver: 'lavapipe' },
      { name: 'sun-close', place: 'sun-close', size: '480x300', seconds: 2400, picture: 'sun-close.png', driver: 'lavapipe' },
    ],
  });

  const overridden = lookJobs({ driver: 'swiftshader', views: [{ place: 'moon-globe', driver: 'swiftshader' }] }, { driver: 'lavapipe' });
  expect(overridden.ok).toBe(true);
  expect(overridden.value.driver).toBe('lavapipe');
  expect(overridden.value.jobs[0].driver).toBe('lavapipe');

  expect(lookJobs([])).toMatchObject({ ok: false, error: { kind: 'invalid-look-list' } });
  expect(lookJobs({ driver: 'metal', views: [{ place: 'moon-globe' }] })).toMatchObject({ ok: false, error: { kind: 'unknown-driver', driver: 'metal' } });
  expect(lookJobs([{ place: 'moon-globe', size: 'bad' }])).toMatchObject({ ok: false, error: { kind: 'invalid-view' } });
  expect(lookJobs([{ place: 'moon-globe', seconds: 3600 }])).toMatchObject({ ok: false, error: { kind: 'invalid-view' } });
  expect(lookJobs([{ place: 'moon-globe', picture: '../escape.png' }])).toMatchObject({ ok: false, error: { kind: 'invalid-view' } });
  expect(lookJobs([{ place: 'moon-globe', picture: 'same.png' }, { place: 'sun-close', picture: 'same.png' }])).toMatchObject({ ok: false, error: { kind: 'duplicate-picture', picture: 'same.png' } });
  expect(lookJobs([{ place: 'basalt-shore' }])).toMatchObject({ ok: false, error: { kind: 'unresolved-shot', place: 'basalt-shore' } });
  expect(planLookJobs({ viewsJson: '{not json' })).toMatchObject({ ok: false, error: { kind: 'invalid-json' } });
  expect(planLookJobs({ file: join(tempDir(), 'missing.json'), viewsJson: '' })).toMatchObject({ ok: false, error: { kind: 'missing-look-file' } });
});

it('plans the repository look.json into valid resolved shots at 480x300', () => {
  const planned = planLookJobs({ file: 'look.json', viewsJson: '', driver: '' });
  expect(planned.ok).toBe(true);
  expect(planned.value.maxParallel).toBe(16);
  expect(planned.value.timeoutMinutes).toBe(50);
  expect(planned.value.jobs.length).toBe(9);
  for (const job of planned.value.jobs) {
    expect(job.size).toBe('480x300');
    const shot = findShot(job.place);
    expect(shot?.address, job.place).toBeTruthy();
    expect(shot?.reason, job.place).toBeUndefined();
  }
});

it('builds opening URLs with galaxy-only at parameter and explicit single-ray settle commands', () => {
  const shore = openingUrl('http://127.0.0.1:4173/', 'bone-shore');
  expect(shore.ok).toBe(true);
  const shoreUrl = new URL(shore.value.url);
  expect(shoreUrl.searchParams.get('at')).toBe('10/273/448/247/0');
  expect(shoreUrl.searchParams.get('numbers')).toBe('0');

  const spiral = openingUrl('http://127.0.0.1:4173/', 'portrait-spiral');
  expect(spiral.ok).toBe(true);
  const spiralUrl = new URL(spiral.value.url);
  expect(spiralUrl.searchParams.get('view')).toBe('light-picture/portrait');
  expect(spiralUrl.searchParams.get('how')).toBe('galaxy-design.10/273/448/247/0=0');

  const steps = viewSteps('portrait-spiral', spiral.value.shot, () => 900);
  expect(steps.map(step => step.name)).toEqual(['view', 'arrive', 'settle', 'look']);
  expect(steps[2].words()).toContain('--rays=1');
  expect(steps[3].words()).toEqual(['look', '--rays=1', '--within=900']);

  expect(parseViewArgs(['--place', 'moon-globe', '--driver', 'lavapipe', '--size', '480x300', '--seconds', '600', '--picture', 'moon-globe.png'])).toMatchObject({
    ok: true, value: { place: 'moon-globe', driver: 'lavapipe', size: '480x300', seconds: 600, picture: 'moon-globe.png' },
  });
});

it('tracks completed and still-pending shader compilation seconds from live console events', () => {
  let clockMs = 1000;
  const log = createProgramLog({ nowMs: () => clockMs });
  expect(log.accept('plain log')).toBeNull();
  expect(log.accept(PROGRAM_PREFIX + JSON.stringify({ event: 'start', id: 1, label: 'air/march', kind: 'compute', sync: false, startedAtS: 1 }))).toContain('air/march');
  clockMs = 12_500;
  expect(log.accept(PROGRAM_PREFIX + JSON.stringify({ event: 'done', id: 1, label: 'air/march', kind: 'compute', sync: false, startedAtS: 1, seconds: 11.5, ok: true }))).toContain('11.5 s');
  expect(log.accept(PROGRAM_PREFIX + JSON.stringify({ event: 'start', id: 2, label: 'clouds/march', kind: 'compute', sync: false, startedAtS: 12.5 }))).toContain('clouds/march');
  clockMs = 20_000;
  const summary = log.summary();
  expect(summary.count).toBe(1);
  expect(summary.pendingCount).toBe(1);
  expect(summary.totalS).toBe(11.5);
  expect(summary.slowest).toMatchObject({ label: 'air/march', seconds: 11.5 });
  expect(summary.pending[0]).toMatchObject({ label: 'clouds/march', seconds: 7.5 });
});

it('records a named wrong-adapter failure and writes diagnostics without saving a picture', async () => {
  const dir = tempDir(), dist = join(dir, 'dist'), outDir = join(dir, 'out');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  let serverClosed = false;
  const { answer } = await runLookView(
    { dist, place: 'moon-globe', size: '480x300', seconds: 60, picture: 'moon-globe.png', driver: 'lavapipe', outDir },
    {
      freePort: async () => 41234,
      preview: async () => ({ resolvedUrls: { local: ['http://127.0.0.1:41234/'] }, close: async () => { serverClosed = true; } }),
      softBrowser: async (_c, { log }) => {
        log('Selected adapter: SwiftShader Device');
        const fault = { kind: 'wrong-adapter', driver: 'lavapipe', adapter: 'google swiftshader', message: 'Asked for lavapipe, got google swiftshader' };
        throw Object.assign(Error(fault.message), { kind: fault.kind, fault });
      },
      nowMs: () => 0,
    },
  );
  expect(serverClosed).toBe(true);
  expect(answer).toMatchObject({ ok: false, driver: 'lavapipe', adapter: 'google swiftshader', picture: null, error: { kind: 'wrong-adapter', driver: 'lavapipe', adapter: 'google swiftshader' } });
  expect(existsSync(join(outDir, 'moon-globe.png'))).toBe(false);
  expect(JSON.parse(readFileSync(join(outDir, 'answer.json'), 'utf8')).error.kind).toBe('wrong-adapter');
  expect(readFileSync(join(outDir, 'console.log'), 'utf8')).toContain('SwiftShader Device');
  expect(existsSync(join(outDir, 'why-late.json'))).toBe(true);
  expect(existsSync(join(outDir, 'programs.json'))).toBe(true);
});

it('captures picture, adapter, why-late and program seconds from a served built page', async () => {
  const dir = tempDir(), dist = join(dir, 'dist'), outDir = join(dir, 'out');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  const handlers = new Map();
  const fakeBrowser = {
    close: async () => {},
    newPage: async () => ({
      on: (name, fn) => { handlers.set(name, fn); },
      addInitScript: async () => {},
      route: async () => {},
      goto: async () => {
        handlers.get('console')?.({ type: () => 'info', text: () => PROGRAM_PREFIX + JSON.stringify({ event: 'start', id: 1, label: 'ground/draw', kind: 'render', sync: false, startedAtS: 0.2 }) });
        handlers.get('console')?.({ type: () => 'info', text: () => PROGRAM_PREFIX + JSON.stringify({ event: 'done', id: 1, label: 'ground/draw', kind: 'render', sync: false, startedAtS: 0.2, seconds: 2.345, ok: true }) });
      },
      waitForFunction: async () => {},
      evaluate: async (_fn, arg) => {
        if (arg === undefined) {
          const text = String(_fn);
          if (text.includes('typeof window.almagest?.ask')) return true;
          if (text.includes('why-late')) return { value: { summary: 'Nothing is late in this picture and no job is under way', jobs: [] } };
          if (text.includes('__almagestPrograms')) return { built: [], pending: [] };
          return true;
        }
        if (arg[0] === 'look') return { value: { png: Buffer.from('PNGDATA').toString('base64'), width: 480, height: 300 } };
        return { value: { ok: true } };
      },
    }),
  };
  const { answer, programs } = await runLookView(
    { dist, place: 'moon-globe', size: '480x300', seconds: 60, picture: 'moon-globe.png', driver: 'lavapipe', outDir },
    {
      freePort: async () => 41235,
      preview: async () => ({ resolvedUrls: { local: ['http://127.0.0.1:41235/'] }, close: async () => {} }),
      softBrowser: async () => fakeBrowser,
      softwareAdapterOf: () => ({ driver: 'lavapipe', adapter: 'mesa software', info: { vendor: 'mesa', architecture: 'software', device: '', description: 'llvmpipe', isFallbackAdapter: true } }),
      nowMs: () => 0,
    },
  );
  expect(answer).toMatchObject({ ok: true, driver: 'lavapipe', adapter: 'mesa software', picture: 'moon-globe.png', whyLateSummary: 'Nothing is late in this picture and no job is under way' });
  expect(readFileSync(join(outDir, 'moon-globe.png'), 'utf8')).toBe('PNGDATA');
  expect(programs.count).toBe(1);
  expect(programs.programs[0]).toMatchObject({ label: 'ground/draw', seconds: 2.345 });
  expect(JSON.parse(readFileSync(join(outDir, 'why-late.json'), 'utf8')).value.summary).toContain('Nothing is late');
});
