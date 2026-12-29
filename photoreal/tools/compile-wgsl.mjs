// Compile every shader the way the renderer assembles it, in Chrome's software WebGPU (no graphics card needed):
//   npm run compile:wgsl
// Every module is compiled whole. Pipelines, bind groups and passes are made and run as the app does, so a layout that does not fit
// its shader fails here too.
// validate:wgsl only parses files one by one and misses names that another file no longer has.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { wgslSkeleton } from './wgsl-skeleton.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', cacheDir: join(root, 'node_modules/.vite-compile'),
  server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome',
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 96, height: 64 } });
  await page.addInitScript(`globalThis.__skeleton = ${wgslSkeleton.toString()};`);
  await page.addInitScript((full) => {
    const skeleton = globalThis.__skeleton;
    // Software start-up outlasts the app's 15 s connection deadline.
    const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a);
    const seen = globalThis.__wgsl = new Map(), D = GPUDevice.prototype, make = D.createShaderModule;
    D.createShaderModule = function (d) {
      const m = make.call(this, d);
      if (!seen.has(d.code)) seen.set(d.code, m.getCompilationInfo().then(i => ({ label: d.label ?? '', code: d.code,
        errors: i.messages.filter(x => x.type === 'error').map(x => `${x.lineNum}: ${x.message} | ${d.code.split('\n')[x.lineNum - 1]?.trim()}`) })));
      return m;
    };
    // Pipelines as the renderer makes them, against their real layouts. Those with long bodies get an empty one with the
    // same resources (wgsl-skeleton.mjs): in software the real march takes minutes. FULL=1: every body real.
    const sources = new WeakMap(), titles = new WeakMap(), bound = new WeakMap(), idle = globalThis.__gpuIdle = new Set(), errors = globalThis.__gpuErrors = [], ran = globalThis.__gpuRan = { pipelines: 0, empty: 0, groups: 0, dispatches: 0, draws: 0 };
    const note = (what, e) => { const m = `${what}: ${e?.message ?? e}`; if (!errors.includes(m)) errors.push(m); };
    const made = D.createShaderModule;
    D.createShaderModule = function (d) { const m = made.call(this, d); sources.set(m, d.code); return m; };
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) { const d = await ask.apply(this, a); d.addEventListener('uncapturederror', e => note('uncaptured', e.error)); d.lost.then(i => { if (i.reason !== 'destroyed') note('device lost', i); }); return d; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync', 'createRenderPipeline', 'createRenderPipelineAsync']) {
      const real = D[name];
      D[name] = function (d) {
        ran.pipelines++;
        const source = d.compute && sources.get(d.compute.module), entry = d.compute?.entryPoint ?? /@compute[\s\S]*?fn\s+(\w+)/.exec(source ?? '')?.[1];
        const s = source && !full && d.layout !== 'auto' ? skeleton(source, entry) : null;
        if (s && s.calls > 6000) { ran.empty++; d = { label: d.label, layout: d.layout, compute: { ...d.compute, module: make.call(this, { code: s.code, label: `${d.label ?? ''} ${entry}` }), entryPoint: entry, constants: undefined } }; }
        const out = real.call(this, d), title = `${d.label ?? sources.get(d.vertex?.module)?.match(/fn (\w+)/)?.[1] ?? ''} ${entry ?? d.fragment?.entryPoint ?? ''}`.trim();
        idle.add(title);
        if (!name.endsWith('Async')) { titles.set(out, title); return out; }
        return out.then(p => { titles.set(p, title); return p; }, e => { note(`pipeline ${title}`, e); throw e; });
      };
    }
    const wrap = (proto, name, f) => { const real = proto[name]; proto[name] = function (...a) { f.call(this, ...a); return real.apply(this, a); }; };
    wrap(D, 'createBindGroup', () => { ran.groups++; });
    for (const [proto, key, names] of [[GPUComputePassEncoder.prototype, 'dispatches', ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']],
      ...[GPURenderPassEncoder, GPURenderBundleEncoder].map(E => [E.prototype, 'draws', ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']])]) {
      wrap(proto, 'setPipeline', function (p) { bound.set(this, p); });
      for (const n of names) wrap(proto, n, function () { ran[key]++; idle.delete(titles.get(bound.get(this))); });
    }
  }, process.env.FULL === '1');
  // A pipeline the app gives up on is reported here, not as an uncaptured error.
  const said = new Set(); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) && /GPU|pipeline|failed/i.test(m.text())) said.add(m.text().slice(0, 900)); });
  if (process.env.VERBOSE) { page.on('console', m => console.log('[page]', m.type(), m.text().slice(0, 300))); page.on('pageerror', e => console.log('[error]', e.message.slice(0, 300))); }
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`);
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
  // Views that ask for further modules: a developed look, film, more bands, a merger, the raw camera.
  const states = [{}, { far: true, camera: { mode: 'orbit', orbitDistance: 30 } }, { obs: { presentMode: 1, look: 'signature' } }, { obs: { look: undefined, filmDevice: 'film_camera' } }, { obs: { filmDevice: 'telescope' }, survey: 'hst_true_halpha' }, { camera: { mode: 'fly', fovYDeg: 0.02 } }, { preset: 'antennae_merger' }];
  // Inside the disc, close to young clusters: the front maps and everything else that waits for a built scene.
  states.splice(2, 0, { built: true, camera: {mode: 'fly', flyPos: [0.4177, 0.4589, 0.0017], flyQuat: [-0.2448, -0.5183, 0.741, -0.3499], flyBankRad: 0, fovYDeg: 50, flyVel: [0, 0, 0], nearClip: 1e-05} });
  // This tree is older than the nebula build and the look pass: neither is in its sources.
  const NEEDED = ['dust march', 'vt-fill (light)'];
  let last = -1;
  await page.waitForFunction(() => { const all = [...globalThis.__wgsl.keys()].join('\n'); return /fn ks_/.test(all); }, null, { timeout: 240000, polling: 500 }).catch(() => console.error('The dust march never asked for its shader.'));
  for (const s of states) {
    await page.evaluate(x => { const g = window.__galaxySession; if (x.preset) g.setScene({ preset: x.preset }); if (x.survey) g.setInstrument({ surveyPreset: x.survey }); if (x.obs) g.setInstrument({ obs: x.obs }); if (x.camera) g.setCamera(x.camera); }, s).catch(e => console.log('state', JSON.stringify(s), String(e).split('\n')[0]));
    if (s.built) await page.waitForFunction(() => globalThis.__vtReady === true, null, { timeout: 240000, polling: 500 }).catch(() => { failed++; console.error('The scene was never built.'); });
    if (s.far) await page.waitForFunction(() => [...globalThis.__wgsl.keys()].some(c => /fn cl_/.test(c)), null, { timeout: 120000, polling: 500 }).catch(() => console.error('The stored pictures from outside never asked for their shader.'));
    for (let quiet = 0; quiet < 6;) { await page.waitForTimeout(500); const n = await page.evaluate(() => globalThis.__wgsl.size); quiet = n === last ? quiet + 1 : 0; last = n; }
  }
  const mods = await page.evaluate(() => Promise.all(globalThis.__wgsl.values()));
  for (const m of mods) if (m.errors.length) { failed++; console.error(`FAILED ${m.label || m.code.slice(0, 60)}\n  ${m.errors.slice(0, 8).join('\n  ')}`); }
  // A ray's walk ends on any row. Sound ones are not cut; one that would go on for ever is, and is counted.
  const other = await browser.newPage();
  await other.route('**/empty.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await other.goto(server.resolvedUrls.local[0] + 'empty.html');
  const walks = await other.evaluate(() => import('/tools/ray-walk.js').then(m => m.rayWalk())).catch(e => ({ errors: [String(e)], rows: [] }));
  const split = await other.evaluate(() => import('/tools/split-telescope.js').then(m => m.splitTelescope())).catch(e => ({ errors: [String(e)], made: 0 }));
  await other.close();
  for (const e of split.errors) { failed++; console.error(`FAILED split telescope: ${e.slice(0, 900)}`); }
  if (split.made) console.log(`split telescope blur: ${split.made} pipelines made by themselves`);
  for (const e of walks.errors) { failed++; console.error(`FAILED ray walk: ${e.slice(0, 900)}`); }
  for (const r of walks.rows) {
    const good = r.done && (r.openEnds || r.cut === 1) && (!r.name.startsWith('a sound') || (r.cut === 0 && r.spans > 0));
    if (!good) failed++;
    console.log(`${good ? 'ok    ' : 'FAILED'} ray walk, ${r.name}: ${r.seen} galaxies, ${r.spans} spans, ${r.idle} empty answers, ${r.cut ? 'cut and counted' : 'ends by itself'}; without caps ${r.openEnds ? `ends after ${r.open}` : `still going after ${r.open}`}`);
  }
  if (walks.rows.length && walks.rows.every(r => r.openEnds)) { failed++; console.error('FAILED ray walk: no case needs the caps, so they are not tested'); }
  const { errors, ran, idle } = await page.evaluate(() => ({ errors: globalThis.__gpuErrors, ran: globalThis.__gpuRan, idle: [...globalThis.__gpuIdle] }));
  for (const e of new Set([...errors, ...said])) { failed++; console.error(`FAILED ${e.slice(0, 900)}`); }
  console.log(`${ran.pipelines} pipelines (${ran.empty} with empty bodies), ${ran.groups} bind groups, ${ran.dispatches} dispatches, ${ran.draws} draws.`);
  if (idle.length) console.log(`Made and checked against their layouts, but never run here: ${idle.join(', ')}`);
  if (!ran.dispatches) { failed++; console.error('Nothing was dispatched.'); }
  const all = mods.map(m => m.code).join('\n'), dir = join(root, 'src/shaders');
  const missed = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.wgsl') && !(split.made && f.endsWith('telescope-split.wgsl'))).filter(f => {
    const names = [...readFileSync(join(dir, f), 'utf8').matchAll(/^\s*(?:@\w+(?:\([^)]*\))?\s*)*fn (\w+)/gm)].map(x => x[1]);
    return names.length && !names.some(n => new RegExp(`fn ${n}\\b`).test(all));
  });
  for (const n of NEEDED) if (!mods.some(m => m.label === n)) { failed++; console.error(`Never compiled: ${n}`); }
  // A shader that nothing here compiles is a fault, not a remark: it may be broken and nobody would know.
  const OUTSIDE = { 'photometric/dust-composition.wgsl': 'only the test probe dust-field-probe.wgsl takes it in' };
  for (const f of missed) if (OUTSIDE[f]) console.log(`Not checked here: ${f}, ${OUTSIDE[f]}`); else { failed++; console.error(`FAILED ${f}: in no module that was compiled, so it is unchecked`); }
  console.log(`${mods.length} modules compiled, ${failed} faults.`);
} finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
