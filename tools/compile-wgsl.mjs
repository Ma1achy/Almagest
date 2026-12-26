// Compile every shader the way the renderer assembles it, in a browser's software WebGPU (no graphics card needed):
//   npm run compile:wgsl
// Every module is compiled whole. Pipelines, bind groups and passes are made and run as the app does, so a layout that does not fit
// its shader fails here too.
// validate:wgsl only parses files one by one and misses names that another file no longer has.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { softBrowser } from './soft-browser.mjs';
import { createServer, transformWithEsbuild } from 'vite';
import { freePort } from './free-port.mjs';
import { wgslSkeleton } from './wgsl-skeleton.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), envFile: false, logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-compile-${process.pid}`),
  server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false } });
await server.listen();
const browser = await softBrowser(chromium);
let failed = 0;
// The nebula build is on another branch until that lands.
const regions = existsSync(join(root, 'src/kinds/nebula/shaders/hii-build.wgsl'));
try {
  const page = await browser.newPage({ viewport: { width: 96, height: 64 } });
  await page.addInitScript(`globalThis.__skeleton = ${wgslSkeleton.toString()};`);
  // Without a chip the first frame shown on a canvas loses the device: the frame goes into a texture of its own, as in bench runs.
  const own = 'src/app/measure/offscreen.ts', { code } = await transformWithEsbuild(readFileSync(join(root, own), 'utf8'), own, { format: 'iife', globalName: '__offscreen', sourcemap: false });
  await page.addInitScript(`${code}\n__offscreen.drawOffscreen();`);
  await page.addInitScript((full) => {
    const skeleton = globalThis.__skeleton;
    // Software start-up outlasts the app's 15 s connection deadline.
    const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a);
    const asked = globalThis.__asked = new Set(), seen = globalThis.__wgsl = new Map(), D = GPUDevice.prototype, make = D.createShaderModule;
    D.createShaderModule = function (d) {
      const m = make.call(this, d);
      asked.add(d.label ?? '');
      if (!seen.has(d.code)) seen.set(d.code, m.getCompilationInfo().then(i => ({ label: d.label ?? '', code: d.code,
        errors: i.messages.filter(x => x.type === 'error').map(x => `${x.lineNum}: ${x.message} | ${d.code.split('\n')[x.lineNum - 1]?.trim()}`) })));
      return m;
    };
    // Pipelines as the renderer makes them, against their real layouts. Those with long bodies get an empty one with the
    // same resources (wgsl-skeleton.mjs): in software the real march takes minutes. FULL=1: every body real.
    const sources = new WeakMap(), titles = new WeakMap(), bound = new WeakMap(), idle = globalThis.__gpuIdle = new Set(), done = new Set(), errors = globalThis.__gpuErrors = [], allMade = globalThis.__gpuMade = new Set(), allReal = globalThis.__gpuReal = new Set(), hollow = globalThis.__gpuHollow = new Set(), ran = globalThis.__gpuRan = { pending: 0, pipelines: 0, empty: 0, left: [], groups: 0, dispatches: 0, draws: 0 };
    const note = (what, e) => { const m = `${what}: ${e?.message ?? e}`; if (!errors.includes(m)) errors.push(m); };
    const made = D.createShaderModule;
    D.createShaderModule = function (d) { const m = made.call(this, d); sources.set(m, d.code); return m; };
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) { const d = await ask.apply(this, a); d.addEventListener('uncapturederror', e => note('uncaptured', e.error)); d.lost.then(i => { if (i.reason !== 'destroyed') note('device lost', i); }); return d; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync', 'createRenderPipeline', 'createRenderPipelineAsync']) {
      const make0 = D[name];
      D[name] = function (d) {
        ran.pipelines++;
        let bare = false; const source = d.compute && sources.get(d.compute.module), entry = d.compute?.entryPoint ?? /@compute[\s\S]*?fn\s+(\w+)/.exec(source ?? '')?.[1];
        // The starlight fill takes its layout from the shader; its empty body names the same resources.
        const s = source && !full && (d.layout !== 'auto' || /^starlight/.test(d.label ?? '')) ? skeleton(source, entry) : null;
        if (s && s.calls > 6000) { bare = true; ran.empty++; ran.left.push(`${d.label ?? ''} ${entry}`.trim()); d = { label: d.label, layout: d.layout, compute: { ...d.compute, module: make.call(this, { code: s.code, label: `${d.label ?? ''} ${entry}` }), entryPoint: entry, constants: undefined } }; }
        const out = make0.call(this, d), title = `${d.label ?? sources.get(d.vertex?.module)?.match(/fn (\w+)/)?.[1] ?? ''} ${entry ?? d.fragment?.entryPoint ?? ''}`.trim();
        allMade.add(title); if (bare) hollow.add(title);
        if (name.endsWith('Async')) { ran.pending++; out.catch(() => {}).finally(() => { ran.pending--; }); }
        // A renderer made anew makes its pipelines again: once run is enough.
        if (!done.has(title)) idle.add(title);
        if (!name.endsWith('Async')) { titles.set(out, title); return out; }
        return out.then(p => { titles.set(p, title); return p; }, e => { note(`pipeline ${title}`, e); throw e; });
      };
    }
    const wrap = (proto, name, f) => { const real = proto[name]; proto[name] = function (...a) { f.call(this, ...a); return real.apply(this, a); }; };
    wrap(D, 'createBindGroup', () => { ran.groups++; });
    for (const [proto, key, names] of [[GPUComputePassEncoder.prototype, 'dispatches', ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']],
      ...[GPURenderPassEncoder, GPURenderBundleEncoder].map(E => [E.prototype, 'draws', ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']])]) {
      wrap(proto, 'setPipeline', function (p) { bound.set(this, p); });
      for (const n of names) wrap(proto, n, function () { const t = titles.get(bound.get(this)); ran[key]++; idle.delete(t); done.add(t); if (!hollow.has(t)) allReal.add(t); if (/^layer front/.test(t)) ran.layer = true; });
    }
  }, process.env.FULL === '1');
  // A pipeline the app gives up on is reported here, not as an uncaptured error.
  const said = new Set(); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) && /GPU|pipeline|failed/i.test(m.text())) said.add(m.text().slice(0, 900)); });
  // An error thrown inside a frame leaves the scene unbuilt with no word on the console.
  page.on('pageerror', e => said.add(`page: ${e.stack ?? e.message}`.slice(0, 900)));
  if (process.env.VERBOSE) { page.on('console', m => console.log('[page]', m.type(), m.text().slice(0, 300))); page.on('pageerror', e => console.log('[error]', e.message.slice(0, 300))); }
  await page.goto(`${server.resolvedUrls.local[0]}headless.html?closure=1`, { timeout: 300000 });
  // The first start makes the whole scene and most pipelines: minutes on a busy machine without a graphics chip.
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 900000 }).catch(async (e) => {
    throw Error(`The engine did not start: ${JSON.stringify(await page.evaluate(() => ({ modules: globalThis.__wgsl?.size, pipelines: globalThis.__gpuRan, errors: globalThis.__gpuErrors })))} ${e.message}`);
  });
  // Views that ask for further modules: a developed look, film, more bands, a merger, the raw camera.
  const states = [{}, { obs: { presentMode: 1, look: 'signature' } }, { obs: { look: undefined, filmDevice: 'portra_lab' } }, { obs: { filmDevice: 'telescope' }, survey: 'hst_true_halpha' }, { preset: 'antennae_merger' }];
  // Inside the disc, beside a young region: the front maps and everything else that waits for a built scene. The region is the
  // brightest of the page's own galaxy that has crafted pieces, seen from twice its radius (hii-gpu.ts), so it wants its largest map.
  // The view's direction does not matter for that.
  states.splice(1, 0, { built: 'hb_store', region: true, camera: {mode: 'fly', flyQuat: [-0.2551, -0.5133, 0.7338, -0.3647], flyBankRad: 0, fovYDeg: 50, flyVel: [0, 0, 0], nearClip: 1e-05} });
  // The same place with the crafted pieces, which are off by default.
  states.splice(2, 0, { built: 'cb_store', params: { craftedGas: true } });
  states[3].params = { craftedGas: false };
  // Near a planet under two suns: the layer in front of the galaxy.
  states.splice(3, 0, { system: 'near', camera: { nearClip: undefined } }, { system: 'near', rings: true, asks: ['body trace, rings'] }, { system: 'suns', star: true, asks: ['body trace, star'] }, { system: 'hole', asks: ['body trace, hole', 'hole gas'], runs: 'hole march bent' }, { system: 'suns', obs: { cameraPreset: 'human_eye' } }, { obs: { cameraPreset: undefined } });
  // Over the sea of a living planet: the trace with it, its clouds and waves.
  states.splice(9, 0, { living: { world: 'wet', sun: 40, height: 12, pitch: -20, fov: 60, change: { clouds: 'cheap' } }, asks: ['body trace, living', 'cloud-march', 'sea-fft'], runs: 'body trace, living body_trace' });
  // Low over the ground of the first planet with lamps on its night side: the light of docs/ports/port-engine-light.md, its three settings on, then off again.
  states.splice(states.findIndex(s => s.star), 0, { system: 'ground', lamps: true, obs: { hazeShadows: true, litExposure: true, litFilm: true, presentMode: 1, look: 'gallery' }, asks: ['body trace, sunview+towns', 'sun view'], runs: 'sun view sun_view_make' },
    { system: 'near', obs: { hazeShadows: undefined, litExposure: undefined, litFilm: undefined, look: undefined } });
  // From outside again, with everything loaded: only a distant camera asks for the pages.
  // Jets of young stars: the march and the point pass with stored flows in them.
  states.push({ obs: { darkMatter: true }, asks: ['dark matter'] }, { obs: { darkMatter: undefined }, params: { jets: 2 }, asks: ['dust march, stored flows'] }, { preset: 'milky_way', params: { jets: 0 }, path: 'face', asks: ['closure march', 'closure read'] });
  // The drawn modes, each until its last pass was drawn: their marks come from a worker and their pipelines are made when a mode is chosen.
  for (const [mode, last, lines] of [['ink', 'drawn vs_ribbon fs_ribbon'], ['ink', 'drawn vs_line fs_line', 'grown'], ['chalk', 'drawn vs_band fs_band'], ['oil', 'oil light fs_page'], ['watercolour', 'wash fs_wash'], ['graphite', 'pencil sheet pencil fs_pencil'], ['wash', 'pencil sheet both fs_both']]) states.push({ obs: { drawn: { mode, lines } }, runs: last });
  const NEEDED = ['body trace', 'layer front', 'telescope wings', 'dust march', 'hii-build', 'remnant-build', 'vt-fill', 'starlight fill', 'starlight', 'stellar source', 'look', 'closure march', 'closure read', 'dark matter', 'dust march, stored flows'];
  await page.evaluate(() => { globalThis.__besideRegion = async (params) => {
    const [{ generateProceduralSplats }, { frontAge, CLOUD_N }, { hasCrafted }, { spitzer }] = await Promise.all(['makers/galaxy/procedural', 'makers/galaxy/scene/hii-clusters', 'makers/galaxy/physics/nebular/crafted', 'makers/galaxy/physics/nebular/front'].map(f => import(`/src/${f}.ts`)));
    const ctx = generateProceduralSplats({ ...params }).structureCtx, pc = 1000 * ctx.gas.kpcPerUnit;
    const best = ctx.hii.clusters.filter(c => hasCrafted(ctx.params.seed >>> 0, c.key, frontAge(c).ageMyr)).sort((a, b) => b.q - a.q)[0];
    if (!best) throw new Error('no region with crafted pieces in this galaxy');
    const [x, y, z] = best.centre;
    return [x, y, z + 2 * spitzer(best.q, CLOUD_N, best.ageMyr) / pc];
  }; });
  let last = -1;
  await page.waitForFunction((regions) => { const all = [...globalThis.__wgsl.keys()].join('\n'); return /fn ks_/.test(all) && (!regions || /fn hb_march/.test(all)); }, regions, { timeout: 240000, polling: 500 }).catch(() => console.error('The dust march or the nebula build never asked for its shader.'));
  // PART=1/2, then PART=2/2 with the same SEEN=<file>: the views in two runs, for a machine too busy to do them in one. Only the last
  // part judges whether every shader was read.
  const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number), cut = i => Math.ceil(states.length * i / parts), whole = part === parts;
  const began = Date.now(), told = new Set();
  const shown = () => page.evaluate(() => window.__galaxySession.renderer.gpu.frames);
  for (const s of states.slice(cut(part - 1), cut(part))) {
    const before = await shown();
    await page.evaluate(async x => { const g = window.__galaxySession; if (x.system) { const [t, b, u] = await Promise.all(['/tests/body/poses.ts', '/src/engine/body/scene.ts', '/src/makers/galaxy/scene/units.ts'].map(f => import(f))), K = u.galaxyScale(g.state().params), hole = x.system === 'hole', scene = hole ? b.fedHole() : b.twoSuns(); if (x.star) scene.spheres.find(s => s.id === 'sun a').star = { seed: 7, gravity: 274, day: 2e6, axes: [1, 0, 0, 0, -1, 0, 0, 0, 1] }; if (x.lamps) scene.spheres.find(s => s.id === 'world').lamps = Array.from({ length: 300 }, (_, i) => { const z = 1 - 2 * (i + .5) / 300, q = Math.sqrt(1 - z * z), R = 3.39e6; return { at: [R * q * Math.cos(2.4 * i), R * q * Math.sin(2.4 * i), R * z], lumens: 1e9, kelvin: 2200, radiusM: 1 }; }); if (x.rings) scene.spheres.find(s => s.id === 'world').ring = { inner: 4.5e6, outer: 8e6, depth: .6, ice: .9, seed: 5, kelvin: 150 }; g.setBodies(scene); const far = 14.4 * scene.spheres[0].radiusM; x.camera = hole ? t.place(scene, K, [.866 * far, 0, .5 * far], [-.866, 0, -.5], [0, 0, 1], 25) : t.poses(scene, K)[x.system]; } else if (x.living) { const [a, u] = await Promise.all(['/tests/living/alone.ts', '/src/makers/galaxy/scene/units.ts'].map(f => import(f))), v = a.viewOf(x.living, u.galaxyScale(g.state().params), 96, 64); g.setBodies(v.scene); x.camera = { ...v.camera }; } else g.setBodies(null); if (x.region) x.camera.flyPos = await globalThis.__besideRegion(g.state().params); if (x.preset || x.params) g.setScene({ preset: x.preset, params: x.params }); if (x.survey) g.setInstrument({ surveyPreset: x.survey }); if (x.obs) g.setInstrument({ obs: x.obs }); if (x.path) x.camera = (await import('/tests/motion-paths.ts')).origin(x.path, g.state().params); if (x.camera) g.setCamera(x.camera); }, s).catch(e => console.log('state', JSON.stringify(s), String(e).split('\n')[0]));
    if (s.built) await page.waitForFunction((pass) => globalThis.__vtReady === true && ![...globalThis.__gpuIdle].some(t => t === pass || t.endsWith(` ${pass}`)), s.built, { timeout: 800000, polling: 500 }).catch(async () => {
      failed++;
      const [settled, idle, light] = await page.evaluate(pass => [globalThis.__vtReady === true, [...globalThis.__gpuIdle].some(t => t === pass || t.endsWith(` ${pass}`)), JSON.stringify({ light: globalThis.__vtLight ?? null, ...(v => v && { sceneBuilt: v.building === v.sceneKey, failed: v.failed, regionMapsWait: v.hii?.waiting, shellMapsWait: v.shells?.waiting, nebulaMapsWait: v.pn?.pending, sumBusy: v.sum?.busy })(window.__galaxySession.renderer.dustVolume?.vt) })], s.built);
      console.error(`${s.built}: ${settled ? '' : `the scene did not settle in time: ${light}. `}${idle ? 'It never ran: nebula maps not built, or the camera of this check no longer stands near a region that needs them.' : 'It ran.'}`);
    });
    if (s.system) await page.waitForFunction(() => globalThis.__gpuRan.layer, null, { timeout: 240000, polling: 500 }).catch(() => { failed++; console.error('The star system never ran.'); });
    // A view counts once it was drawn (twice: the first picture may still be of the view before) and has asked for its own shaders.
    // A settled view stands still, so the engine is told to draw again.
    await page.waitForFunction(({ before, asks, runs }) => { const g = window.__galaxySession, n = g.renderer.gpu.frames, open = n < before + 2 || asks.some(a => !globalThis.__asked.has(a)) || runs && !globalThis.__gpuReal.has(runs); if (open) g.renderer.gpu.onOpticsReady(); return !open && !globalThis.__gpuRan.pending; }, { before, asks: s.asks ?? [], runs: s.runs }, { timeout: 800000, polling: 1000 }).catch(async () => {
      failed++; const [n, pending, left] = await page.evaluate(asks => [window.__galaxySession.renderer.gpu.frames, globalThis.__gpuRan.pending, asks.filter(a => !globalThis.__asked.has(a))], s.asks ?? []);
      console.error(`NOT SHOWN ${JSON.stringify({ ...s, camera: undefined })}: ${n - before} pictures, ${pending} pipelines still being made, never asked for: ${left.join(', ') || 'none'}`); });
    for (let quiet = 0; quiet < 6;) { await page.waitForTimeout(500); const n = await page.evaluate(() => globalThis.__wgsl.size); quiet = n === last ? quiet + 1 : 0; last = n; }
    const gone = await page.evaluate(() => globalThis.__gpuErrors.find(e => e.startsWith('device lost')));
    if (gone) throw Error(`NO VERDICT: the device went before the shaders were read. ${gone}`);
    for (const e of [...await page.evaluate(() => globalThis.__gpuErrors), ...said]) if (!told.has(e)) { told.add(e); console.log(`so far: ${e.slice(0, 600)}`); }
    console.log(`${Math.round((Date.now() - began) / 1000)} s: ${JSON.stringify({ ...s, camera: undefined })}, ${await shown() - before} pictures`);
  }
  // Pages, near groups and the like ask for their modules late. Wait for all of them, not for a quiet moment.
  // Not an async test: its promise would count as true at once.
  if (whole && parts === 1) await page.waitForFunction((names) => names.every(n => globalThis.__asked.has(n)), NEEDED, { timeout: 240000, polling: 500 })
    .catch(() => console.error('Not every module in the list was asked for.'));
  const mods = await page.evaluate(() => Promise.all(globalThis.__wgsl.values()));
  for (const m of mods) if (m.errors.length) { failed++; console.error(`FAILED ${m.label || m.code.slice(0, 60)}\n  ${m.errors.slice(0, 8).join('\n  ')}`); }
  // A ray's walk ends on any row. Sound ones are not cut; one that would go on for ever is, and is counted.
  const other = await browser.newPage();
  await other.route('**/empty.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await other.goto(server.resolvedUrls.local[0] + 'empty.html');
  const walks = await other.evaluate(() => import('/tools/ray-walk.js').then(m => m.rayWalk())).catch(e => ({ errors: [String(e)], rows: [] }));
  // Modules outside src/shaders that no pipeline takes yet: compiled whole by themselves.
  const alone = await other.evaluate(async files => { const dev = await (await navigator.gpu.requestAdapter()).requestDevice(), out = [];
    for (const f of files) { const { default: code } = await import(`${f}?raw`); const info = await dev.createShaderModule({ code }).getCompilationInfo(); out.push([f, info.messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message}`)]); }
    dev.destroy(); return out; }, ['/src/engine/dist.wgsl']).catch(e => [['modules by themselves', [String(e)]]]);
  for (const [f, errors] of alone) { if (errors.length) { failed++; console.error(`FAILED ${f}\n  ${errors.slice(0, 8).join('\n  ')}`); } else console.log(`ok     ${f} by itself`); }
  await other.close();
  for (const e of walks.errors) { failed++; console.error(`FAILED ray walk: ${e.slice(0, 900)}`); }
  for (const r of walks.rows) {
    const good = r.done && (r.openEnds || r.cut === 1) && (!r.name.startsWith('a sound') || (r.cut === 0 && r.spans > 0));
    if (!good) failed++;
    console.log(`${good ? 'ok    ' : 'FAILED'} ray walk, ${r.name}: ${r.seen} galaxies, ${r.spans} spans, ${r.idle} empty answers, ${r.cut ? 'cut and counted' : 'ends by itself'}; without caps ${r.openEnds ? `ends after ${r.open}` : `still going after ${r.open}`}`);
  }
  if (walks.rows.length && walks.rows.every(r => r.openEnds)) { failed++; console.error('FAILED ray walk: no case needs the caps, so they are not tested'); }
  const { errors, ran, passes } = await page.evaluate(() => ({ errors: globalThis.__gpuErrors, ran: globalThis.__gpuRan, passes: { made: [...globalThis.__gpuMade], real: [...globalThis.__gpuReal], hollow: [...globalThis.__gpuHollow] } }));
  for (const e of new Set([...errors, ...said])) { failed++; console.error(`FAILED ${e.slice(0, 900)}`); }
  console.log(`${ran.pipelines} pipelines (${ran.empty} with empty bodies), ${ran.groups} bind groups, ${ran.dispatches} dispatches, ${ran.draws} draws.`);
  if (!ran.dispatches) { failed++; console.error('Nothing was dispatched.'); }
  const all = mods.map(m => m.code).join('\n'), dir = join(root, 'src');
  // Read: the page imported the file, and a function of it is in a compiled module. A name alone can come from another file.
  const loaded = new Set([...server.moduleGraph.idToModuleMap.keys()].map(id => id.split('?')[0]));
  const missed = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.wgsl')).filter(f => {
    if (!loaded.has(join(dir, f))) return true;
    const names = [...readFileSync(join(dir, f), 'utf8').matchAll(/^\s*(?:@\w+(?:\([^)]*\))?\s*)*fn (\w+)/gm)].map(x => x[1]);
    return names.length && !names.some(n => new RegExp(`fn ${n}\\b`).test(all));
  });
  const before = process.env.SEEN && existsSync(process.env.SEEN) && part > 1 ? JSON.parse(readFileSync(process.env.SEEN, 'utf8')) : { labels: [], read: null, passes: { made: [], real: [], hollow: [] } };
  for (const k of Object.keys(passes)) passes[k] = [...new Set([...before.passes[k], ...passes[k]])].sort();
  const labels = new Set([...before.labels, ...mods.map(m => m.label)]);
  if (before.read) missed.splice(0, missed.length, ...missed.filter(f => !before.read.includes(f)));
  if (!whole) {
    writeFileSync(process.env.SEEN, JSON.stringify({ labels: [...labels], passes, read: readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.wgsl') && !missed.includes(f)) }));
    console.log(`Part ${part} of ${parts}: ${mods.length} modules compiled, ${failed} faults. Whether every shader was read is for the last part to say.`);
    
  }
  // Three lists over all parts. A name in the last two is a fault unless compile-wgsl-known.json gives its reason.
  if (whole) {
    const known = JSON.parse(readFileSync(join(root, 'tools/compile-wgsl-known.json'), 'utf8')), drawn = new Set(passes.real), only = passes.made.filter(t => !drawn.has(t)), never = [...NEEDED.filter(n => !labels.has(n)), ...missed];
    const reason = n => known[n] ?? known[Object.keys(known).find(k => k.endsWith('/') && n.startsWith(k))];
    const list = (title, names) => { console.log(`\n${title}: ${names.length}`); for (const n of names) { const why = reason(n); if (!why) failed++; console.log(`  ${why ? '' : 'FAULT '}${n}${passes.hollow.includes(n) ? ' (empty body)' : ''}${why ? `: ${why}` : ''}`); } };
    console.log(`\nDrawn and run with its real body: ${drawn.size}\n  ${[...drawn].join(', ')}`);
    list('Compiled only', only); list('Never reached', never);
    // A file is reached when a function of it was compiled, a pass when it was drawn. A pass that no view made was not reached: it is
    // in neither list above, so it is named here with its reason and still owed.
    // A label may change while the entry point stays, so a name that nothing was made under counts as drawn if its entry point was.
    const file = n => /\/$|\.wgsl$/.test(n), entry = n => n.split(' ').pop(), entries = new Set(passes.real.map(entry));
    const reached = n => drawn.has(n) || !passes.made.includes(n) && entries.has(entry(n));
    const unmade = Object.keys(known).filter(n => !file(n) && !passes.made.includes(n) && !reached(n));
    list('Never made by the views here', unmade);
    // With whole bodies (FULL=1) the slow ones do run: their reasons are for the ordinary check and stay.
    const slow = n => process.env.FULL === '1' && known[n].startsWith('too slow here');
    for (const n of Object.keys(known)) if (slow(n)) continue; else if (file(n) ? !never.some(x => x === n || (n.endsWith('/') && x.startsWith(n))) : reached(n)) { failed++; console.log(`  FAULT ${n} is reached now: take it off compile-wgsl-known.json`); }
  }
  if (whole) console.log(`${mods.length} modules compiled, ${failed} faults.`);
} finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
