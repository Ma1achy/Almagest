import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium as defaultChromium } from '@playwright/test';
import { preview as defaultPreview } from 'vite';
import { pageWords } from '../../src/ui/agent/verbs.dev.mjs';
import { freePort as defaultFreePort } from './browser/free-port.mjs';
import { softBrowser as defaultSoftBrowser, softwareAdapterOf as defaultSoftwareAdapterOf, softwareDriver, verifySoftwareAdapter } from './browser/soft-browser.mjs';
import { createProgramLog, pipelineTimerScript } from './look-programs.mjs';
import { findShot, shotFlight, shotStart } from './session/shots.mjs';
import { bareQuery } from './twin/query.mjs';

const GALAXY_ADDRESS = /^-?\d+\/-?\d+\/-?\d+\/-?\d+\/\d+$/;
const SIZE_PATTERN = /^[1-9]\d{0,4}x[1-9]\d{0,4}$/;
const GPU_REFUSAL = '[Almagest GPU]';
// source: OURS, bounded diagnostic readback after capture or timeout so artifacts still upload before the 50-minute job cap
const WHY_LATE_TIMEOUT_MS = 30_000;
const PROGRAMS_TIMEOUT_MS = 10_000;

const round2 = value => Math.round(value * 100) / 100;

/** Builds the opening URL on the served built page for `place` (a shot name or address). */
export function openingUrl(baseUrl, place, shots = findShot) {
  const shot = shots?.(place);
  if (shot && !shot.address) {
    return { ok: false, error: { kind: 'unresolved-shot', place, reason: shot.reason ?? 'no address', message: `Shot '${place}' has no address: ${shot.reason ?? 'unresolved'}` } };
  }
  const setup = shot ? shotStart(shot) : {};
  const address = shot?.address ?? place;
  const galaxyPart = address.split('>')[0];
  const at = GALAXY_ADDRESS.test(galaxyPart) ? '&at=' + encodeURIComponent(galaxyPart) : '';
  const query = bareQuery({ seed: setup.seed, change: setup.change, view: setup.view }) + '&numbers=0' + at;
  const root = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  return { ok: true, value: { url: root + 'index.html' + query, shot, setup } };
}

/** Command sequence to arrive, settle with 1 ray per pixel, and capture `place` on the page. */
export function viewSteps(place, shot, secondsFor) {
  const steps = [];
  if (shot?.view) steps.push({ name: 'view', words: () => ['view', shot.view, `--within=${secondsFor()}`] });
  if (shot) {
    steps.push({ name: 'arrive', words: () => pageWords(shotFlight(shot, secondsFor(), true)) });
    steps.push({
      name: 'settle',
      words: () => {
        const flight = shotFlight(shot, secondsFor(), false);
        return pageWords({ ...flight, flags: { ...flight.flags, rays: '1' } });
      },
    });
  } else {
    steps.push({ name: 'arrive', words: () => ['go', place, '--arrive', `--within=${secondsFor()}`] });
    steps.push({ name: 'settle', words: () => ['go', place, '--rays=1', `--within=${secondsFor()}`] });
  }
  steps.push({ name: 'look', words: () => ['look', '--rays=1', `--within=${secondsFor()}`] });
  return steps;
}

/** Parses CLI flags for `look-view.mjs`. */
export function parseViewArgs(argv) {
  const flags = Object.create(null);
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) return { ok: false, error: { kind: 'invalid-args', message: `Unexpected argument '${token}'` } };
    const [key, inline] = token.slice(2).split(/=(.*)/s);
    const value = inline ?? argv[++i];
    if (value === undefined || value.startsWith('--')) return { ok: false, error: { kind: 'invalid-args', message: `Give --${key} a value` } };
    flags[key] = value;
  }
  const place = (flags.place ?? '').trim();
  const size = (flags.size ?? '480x300').trim();
  const seconds = Number(flags.seconds ?? 2400);
  const picture = (flags.picture ?? `${place.toLowerCase().replace(/[^a-z0-9._-]+/g, '-') || 'view'}.png`).trim();
  const dist = flags.dist ?? 'dist';
  const outDir = flags['out-dir'] ?? 'pictures';
  const driver = softwareDriver(flags.driver);
  if (!driver.ok) return driver;
  if (!place) return { ok: false, error: { kind: 'invalid-args', message: 'Give --place NAME' } };
  if (!SIZE_PATTERN.test(size)) return { ok: false, error: { kind: 'invalid-args', message: `Invalid --size '${size}'. Use WIDTHxHEIGHT` } };
  if (!Number.isFinite(seconds) || seconds <= 0) return { ok: false, error: { kind: 'invalid-args', message: `Invalid --seconds '${flags.seconds}'` } };
  if (basename(picture) !== picture || !/\.png$/i.test(picture)) return { ok: false, error: { kind: 'invalid-args', message: `Invalid --picture '${picture}'` } };
  return { ok: true, value: { dist, place, size, seconds, picture, driver: driver.value, outDir } };
}

function timed(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(Error(`${label} timed out after ${Math.round(ms / 1000)} s`), { kind: 'timeout', fault: { kind: 'timeout', step: label, seconds: Math.round(ms / 1000), message: `${label} timed out after ${Math.round(ms / 1000)} s` } })), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

function faultOf(error, fallbackKind = 'view-failed') {
  if (error && typeof error === 'object' && error.fault && typeof error.fault.kind === 'string') return error.fault;
  return { kind: error?.kind ?? fallbackKind, message: error instanceof Error ? error.message : String(error) };
}

/** Captures one view from a pre-built `dist/` page on a verified software adapter, always writing diagnostics. */
export async function runLookView(options, deps = {}) {
  const {
    chromium = defaultChromium,
    preview = defaultPreview,
    freePort = defaultFreePort,
    softBrowser = defaultSoftBrowser,
    softwareAdapterOf = defaultSoftwareAdapterOf,
    shots = findShot,
    nowMs = () => performance.now(),
  } = deps;
  const { dist, place, size, seconds, picture, driver, outDir } = options;
  const [width, height] = size.split('x').map(Number);
  mkdirSync(outDir, { recursive: true });

  const startedMs = nowMs();
  const deadlineMs = startedMs + seconds * 1000;
  const remainingMs = () => Math.max(1000, Math.floor(deadlineMs - nowMs()));
  const remainingS = () => Math.max(1, Math.ceil(remainingMs() / 1000));

  const consoleLines = [];
  const gpuRefusals = [];
  const programLog = createProgramLog({ nowMs });
  const pushConsole = (source, text) => {
    const elapsed = round2((nowMs() - startedMs) / 1000).toFixed(2);
    consoleLines.push(`[${elapsed}s] [${source}] ${text}`);
  };

  let server, browser, page, crashed = false;
  let adapter = null, adapterInfo = null, whyLate = null, pictureWritten = null, failure = null;

  const writeArtifacts = () => {
    const programs = programLog.summary();
    writeFileSync(join(outDir, 'console.log'), consoleLines.join('\n') + (consoleLines.length ? '\n' : ''));
    writeFileSync(join(outDir, 'programs.json'), JSON.stringify(programs, null, 2) + '\n');
    writeFileSync(join(outDir, 'why-late.json'), JSON.stringify(whyLate ?? { ok: false, error: failure ?? { kind: 'not-collected', message: 'why-late could not be read from the page' } }, null, 2) + '\n');
    const answer = {
      ok: !failure,
      place,
      size,
      seconds,
      driver,
      adapter: adapter ?? failure?.adapter ?? null,
      ...(adapterInfo ? { adapterInfo } : {}),
      picture: pictureWritten,
      elapsedS: round2((nowMs() - startedMs) / 1000),
      gpuRefusals: gpuRefusals.length,
      programs: {
        count: programs.count,
        pendingCount: programs.pendingCount,
        totalS: programs.totalS,
        slowest: programs.slowest,
      },
      whyLateSummary: whyLate?.value?.summary ?? null,
      ...(failure ? { error: failure } : {}),
    };
    writeFileSync(join(outDir, 'answer.json'), JSON.stringify(answer, null, 2) + '\n');
    return { answer, programs };
  };

  try {
    const distDir = resolve(dist);
    if (!existsSync(join(distDir, 'index.html'))) {
      failure = { kind: 'missing-dist', dist: distDir, message: `Built page not found at ${join(distDir, 'index.html')}` };
      return writeArtifacts();
    }
    server = await preview({ configFile: false, logLevel: 'error', build: { outDir: distDir }, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } });
    const baseUrl = server.resolvedUrls.local[0];
    const opened = openingUrl(baseUrl, place, shots);
    if (!opened.ok) {
      failure = opened.error;
      return writeArtifacts();
    }

    browser = await softBrowser(chromium, { driver, log: line => pushConsole('browser', line) });
    const verified = softwareAdapterOf(browser) ?? (() => null)();
    if (verified) {
      adapter = verified.adapter;
      adapterInfo = verified.info ?? null;
    } else {
      const checked = await verifySoftwareAdapter(browser, driver);
      if (!checked.ok) {
        failure = checked.error;
        return writeArtifacts();
      }
      adapter = checked.value.adapter;
      adapterInfo = checked.value.info ?? null;
    }
    pushConsole('adapter', `${driver}: ${adapter}`);

    page = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height }, reducedMotion: 'reduce' });
    page.on('console', msg => {
      const text = msg.text();
      const progLine = programLog.accept(text);
      if (progLine) { pushConsole('program', progLine); return; }
      pushConsole(`console.${msg.type()}`, text);
      if (text.startsWith(GPU_REFUSAL)) gpuRefusals.push(text.slice(GPU_REFUSAL.length + 1));
    });
    page.on('pageerror', error => pushConsole('pageerror', error?.stack || error?.message || String(error)));
    page.on('crash', () => { crashed = true; pushConsole('crash', 'The page crashed'); });
    await page.addInitScript({ content: pipelineTimerScript() });
    const origin = new URL(opened.value.url).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());

    await page.goto(opened.value.url, { waitUntil: 'domcontentloaded', timeout: remainingMs() });
    await page.waitForFunction(() => Boolean(window.almagest?.ready || globalThis.almagestPlace?.()?.pictureFrame > 0), null, { timeout: remainingMs(), polling: 250 });
    const hasHook = await page.evaluate(() => typeof window.almagest?.ask === 'function');
    if (!hasHook) {
      failure = { kind: 'missing-agent-hook', message: 'Built page has no window.almagest.ask (build with NODE_ENV=development npx vite build --mode development)' };
      return writeArtifacts();
    }

    let looked = null;
    for (const step of viewSteps(place, opened.value.shot, remainingS)) {
      const words = step.words();
      pushConsole('step', `${step.name}: ${words.join(' ')}`);
      const reply = await timed(page.evaluate(asked => window.almagest.ask(asked), words), remainingMs() + 5000, step.name);
      if (step.name === 'look') looked = reply;
    }

    const png = looked?.value?.png;
    if (typeof png !== 'string' || !png.length) {
      failure = { kind: 'no-picture', message: 'look returned no PNG data' };
    } else {
      writeFileSync(join(outDir, picture), Buffer.from(png, 'base64'));
      pictureWritten = picture;
    }
    if (!failure && gpuRefusals.length) {
      failure = { kind: 'gpu-refused', count: gpuRefusals.length, first: gpuRefusals[0].split('\n')[0], message: `Device refused ${gpuRefusals.length} operation(s); first: ${gpuRefusals[0].split('\n')[0]}` };
    }
  } catch (error) {
    failure = faultOf(error);
    pushConsole('error', `${failure.kind}: ${failure.message}`);
  } finally {
    if (page && !crashed) {
      try {
        whyLate = await timed(page.evaluate(() => window.almagest?.ask?.(['why-late', '--all']) ?? null), WHY_LATE_TIMEOUT_MS, 'why-late');
      } catch (error) {
        whyLate = { ok: false, error: faultOf(error, 'why-late-failed') };
      }
      try {
        const snapshot = await timed(page.evaluate(() => globalThis.__almagestPrograms?.snapshot?.() ?? null), PROGRAMS_TIMEOUT_MS, 'programs');
        programLog.mergePage(snapshot);
      } catch (error) {
        pushConsole('programs-read-error', String(error?.message ?? error));
      }
    }
    try { await browser?.close(); } catch (error) { pushConsole('close-error', String(error?.message ?? error)); }
    try { await server?.close(); } catch (error) { pushConsole('server-close-error', String(error?.message ?? error)); }
  }

  return writeArtifacts();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parsed = parseViewArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`${parsed.error.kind}: ${parsed.error.message}`);
    process.exit(2);
  }
  const { answer, programs } = await runLookView(parsed.value);
  console.error(`driver=${answer.driver} adapter=${answer.adapter ?? 'none'} ok=${answer.ok} elapsedS=${answer.elapsedS} programs=${programs.count} (${programs.totalS} s, ${programs.pendingCount} pending)`);
  for (const row of programs.programs.slice(0, 10)) {
    console.error(`  program ${row.seconds} s  ${row.label} (${row.kind}${row.ok ? '' : ', FAILED'})`);
  }
  if (programs.pending.length) {
    for (const row of programs.pending) console.error(`  pending ${row.seconds} s  ${row.label} (${row.kind})`);
  }
  if (!answer.ok) console.error(`FAILED (${answer.error.kind}): ${answer.error.message}`);
  process.stdout.write(JSON.stringify(answer) + '\n');
  if (!answer.ok) process.exitCode = 1;
}
