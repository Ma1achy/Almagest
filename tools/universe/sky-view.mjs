// Views of the engine with the catalogue as its sky, in the software browser.
//   node tools/universe/sky-view.mjs OUTPUT_DIR SHOTS.json [--root CHECKOUT] [--size 640x400] [--seconds 900]
// SHOTS: [{ name, scene?, obs?, camera?, universe?: true, depth?, fly?: ADDRESS, share?, row? }]. One page for all; each shot changes what it names.
// --sky empties the long marches, whose compiling takes a software browser ten minutes: stars and sky only, for a look at the sky.
// --frames N takes the picture after N frames of the march's mean instead of all 16: grainier, for a look at shapes.
// --count adds the march's own counts to NAME.json: samples, steps and rays of the picture's frames.
// Writes NAME.png and NAME.json (state, counts of the sky's lists, seconds). Prints what the page says is wrong.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { freePort } from '../free-port.mjs';
import { softBrowser } from '../soft-browser.mjs';
import { wgslSkeleton } from '../wgsl-skeleton.mjs';

const args = process.argv.slice(2), flag = n => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); }, bare = flag('--sky'), count = flag('--count');
const option = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args.splice(i, 2)[1]; };
const root = resolve(option('--root', '.')), [width, height] = option('--size', '640x400').split('x').map(Number), most = 1000 * +option('--seconds', 900), frames = +option('--frames', 0);
const [out, list] = args, shots = JSON.parse(readFileSync(list, 'utf8')), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
mkdirSync(out, { recursive: true });
// This browser can compute and not show (app/measure/offscreen.ts), so the page draws into a texture of its own.
// The light on the dust is worked out in slices of 5 to 12 ms, hundreds of frames of them: a processor has no picture to hold up, so longer ones here.
const patient = { name: 'offscreen', enforce: 'pre', transform(code, id) { if (id.split('?')[0].endsWith('/volume/starlight.ts')) return code.replace('SLICE_MS = 5, LOADING_SLICE_MS = 12', 'SLICE_MS = 1500, LOADING_SLICE_MS = 1500'); return id.split('?')[0].endsWith('/src/headless.ts') ? "import { drawOffscreen, readOffscreen } from './measure/offscreen'; drawOffscreen(); globalThis.__read = readOffscreen;\n" + code : undefined; } };
const server = await createServer({ root, configFile: false, envFile: false, plugins: [patient], cacheDir: join(tmpdir(), `vite-sky-${process.pid}`), worker: { format: 'es' }, define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }), __ALMAGEST_VERSION__: '"0"' },
  server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await softBrowser(chromium), page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
page.setDefaultTimeout(most);
// The software browser needs minutes for its first pipelines; the page gives a graphics chip 15 s.
await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 || ms === 60000 ? 9e5 : ms, ...a); });
page.on('pageerror', e => console.log('page error', e.message.slice(0, 600)));
page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('404')) console.log(m.type(), m.text().slice(0, 600)); });
// What the page asks of the device: shaders by hash, buffers and textures by size and use. Two builds that draw alike with something off ask alike.
await page.addInitScript(() => {
  globalThis.__frames = 0; const submit = GPUQueue.prototype.submit; GPUQueue.prototype.submit = function (b) { globalThis.__frames++; return submit.call(this, b); };
  const D = GPUDevice.prototype, asked = globalThis.__asked = { shaders: new Set(), buffers: new Set(), textures: new Set(), pipelines: new Set() };
  const hash = s => { let a = 0x811c9dc5, b = 0x1000193; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b); } return (a >>> 0).toString(16) + (b >>> 0).toString(16) + ':' + s.length; };
  for (const [name, note] of [['createShaderModule', d => asked.shaders.add(hash(d.code))], ['createBuffer', d => asked.buffers.add(`${d.label ?? ''} ${d.size} ${d.usage}`)], ['createTexture', d => asked.textures.add(`${JSON.stringify(d.size)} ${d.format} ${d.usage}`)],
    ['createComputePipelineAsync', d => asked.pipelines.add(d.compute.entryPoint)], ['createComputePipeline', d => asked.pipelines.add(d.compute.entryPoint)], ['createRenderPipelineAsync', d => asked.pipelines.add(d.fragment?.entryPoint)], ['createRenderPipeline', d => asked.pipelines.add(d.fragment?.entryPoint)]]) {
    const real = D[name]; D[name] = function (d) { note(d); return real.call(this, d); };
  }
});
if (bare) {
  await page.addInitScript(`globalThis.__skeleton = ${wgslSkeleton.toString()};`);
  await page.addInitScript(() => {
    const D = GPUDevice.prototype, make = D.createShaderModule, sources = new WeakMap();
    D.createShaderModule = function (d) { const m = make.call(this, d); sources.set(m, d.code); return m; };
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) { const real = D[name]; D[name] = function (d) {
      const source = sources.get(d.compute.module), entry = d.compute.entryPoint ?? /@compute[\s\S]*?fn\s+(\w+)/.exec(source ?? '')?.[1], s = source && d.layout !== 'auto' ? globalThis.__skeleton(source, entry) : null;
      if (s && s.calls > 6000) d = { label: d.label, layout: d.layout, compute: { ...d.compute, module: make.call(this, { code: s.code }), entryPoint: entry, constants: undefined } };
      return real.call(this, d); }; }
  });
}
let failed = 0;
// Every half minute, what the page is at.
const watch = setInterval(() => page.evaluate(() => { const g = window.__galaxySession, t = g?.telemetry(), u = g?.universe?.(); const d = g?.renderer.resources?.dustVolume, v = d?.vt; return g && { made: d && [!!d.ksPipes && 'kernels', d.carriedPipes ? 'carried' : v?.carries && 'carried wanted', v?.active && 'scene', v?.awaiting && 'building', v?.trouble, d.accFrames].filter(x => x !== false && x != null), vt: globalThis.__vtReady, dust: globalThis.__dustFieldReady, adding: t?.dustAccumulating, waiting: t?.waiting, drawn: !!t, march: (d => d && { frames: d.accFrames, settled: d.vt?.settled, sum: d.vt?.sum.busy, hii: d.vt?.hii.waiting, shells: d.vt?.shells.waiting, pn: d.vt?.pn.pending, key: d.vt?.version.slice(-12) })(g.renderer.resources?.dustVolume), asks: globalThis.__frames, sky: u && [u.last.magnitude, u.last.count, u.empty, u.stage?.key] }; }).then(x => console.log(at(), JSON.stringify(x))).catch(() => {}), 30000);
try {
  await page.goto(`${server.resolvedUrls.local[0]}headless.html?scenario=${shots[0].scene ?? 'spiral'}${count ? '&vtCount=1' : ''}`);
  await page.waitForFunction(() => window.__galaxySession, null, { polling: 500 });
  console.log('page', at());
  for (const s of shots) try {
    await page.evaluate(async s => {
      const g = window.__galaxySession;
      if (s.scene) g.setScene({ preset: s.scene });
      if (s.params) g.setScene({ params: s.params });
      if (s.obs) g.setInstrument({ obs: s.obs });
      if (s.mode) g.setCameraMode(s.mode);
      if (s.camera) g.setCamera(s.camera);
    }, s);
    if (s.universe) {
      await page.waitForFunction(depth => { const u = window.__galaxySession.universe(); return u && (u.last.magnitude >= depth || u.trouble || u.last.magnitude >= u.goal); }, s.depth ?? 12, { polling: 500 });
      if (s.fly) await page.evaluate(async ([key, share]) => { const u = window.__galaxySession.universe(); await u.flyTo({ galaxy: (([level, x, y, z, ...path]) => ({ level, cell: [x, y, z], path }))(key.split('/').map(Number)) }, share); }, [s.fly, s.share ?? 1]);
      if (s.fly) await page.waitForFunction(() => !window.__galaxySession.universe().travelling, null, { polling: 500 });
    }
    // The scene's galaxy as its row of the sky, or in full again: the two sides of a hand-over from one place.
    if (s.row !== undefined) await page.evaluate(on => { const u = window.__galaxySession.universe(); if (on) { u.handOver = () => {}; u.fold(); } else delete u.handOver; }, s.row);
    await page.waitForTimeout(800);
    await page.waitForFunction(([bare, frames]) => {
      const g = window.__galaxySession, d = g.renderer.resources?.dustVolume, held = frames && d?.accFrames >= frames && !d.awaitsCarried && !d.waiting && !d.making;
      const ok = g.telemetry() && (bare || (globalThis.__vtReady !== false && globalThis.__dustFieldReady !== false && (held || g.telemetry().dustAccumulating === false))), now = performance.now();
      if (!ok) globalThis.__since = 0; else globalThis.__since ||= now;
      return ok && now - globalThis.__since > (held ? 0 : 1500);
    }, [bare, frames], { polling: 500 });
    const png = await page.evaluate(async () => {
      await window.__galaxySession.picture();
      const { width, height, data } = await globalThis.__read(document.getElementById('galaxy-canvas')), c = new OffscreenCanvas(width, height);
      c.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768));
      return btoa(t);
    });
    writeFileSync(join(out, s.name + '.png'), Buffer.from(png, 'base64'));
    const state = await page.evaluate(async () => { const g = window.__galaxySession, u = g.universe?.(); return { counts: await g.renderer.resources?.dustVolume?.vt?.readStats(), asked: Object.fromEntries(Object.entries(globalThis.__asked).map(([k, v]) => [k, [...v].map(String).sort()])), state: structuredClone(g.state()), sky: u && { counts: u.counts, last: u.last, empty: u.empty, stage: u.stage.key, trouble: u.trouble, targets: u.targets(12) } }; });
    writeFileSync(join(out, s.name + '.json'), JSON.stringify(state, null, 1));
    console.log(s.name, at(), JSON.stringify(state.counts), JSON.stringify(state.sky && { ...state.sky, targets: state.sky.targets.slice(0, 5).map(t => [t.key, t.kind, +t.size.toFixed(2), +t.distance.toFixed(3)]) }));
  } catch (e) { failed++; console.log(s.name, 'FAILED', at(), e.message.slice(0, 600)); }
} finally { clearInterval(watch); await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
