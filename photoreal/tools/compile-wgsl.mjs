// Compile every shader the way the renderer assembles it, in Chrome's software WebGPU (no graphics card needed):
//   npm run compile:wgsl
// The app runs with empty pipelines, so only the shader compiler works; every module it asks for is checked.
// validate:wgsl only parses files one by one and misses names that another file no longer has.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', cacheDir: join(root, 'node_modules/.vite-compile'),
  server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome',
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-crash-reporter'] });
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 96, height: 64 } });
  await page.addInitScript(() => {
    // Software start-up outlasts the app's 15 s connection deadline.
    const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 9e5 : ms, ...a);
    const seen = globalThis.__wgsl = new Map(), D = GPUDevice.prototype, make = D.createShaderModule;
    D.createShaderModule = function (d) {
      const m = make.call(this, d);
      if (!seen.has(d.code)) seen.set(d.code, m.getCompilationInfo().then(i => ({ label: d.label ?? '', code: d.code,
        errors: i.messages.filter(x => x.type === 'error').map(x => `${x.lineNum}: ${x.message} | ${d.code.split('\n')[x.lineNum - 1]?.trim()}`) })));
      return m;
    };
    // Same layout, no work: software pipelines of the real march would take minutes.
    for (const name of ['createComputePipeline', 'createComputePipelineAsync']) {
      const real = D[name];
      D[name] = function (d) {
        if (d.layout === 'auto') return real.call(this, d);
        return real.call(this, { label: d.label, layout: d.layout, compute: { module: make.call(this, { code: '@compute @workgroup_size(1) fn main() {}' }), entryPoint: 'main' } });
      };
    }
  });
  if (process.env.VERBOSE) { page.on('console', m => console.log('[page]', m.type(), m.text().slice(0, 300))); page.on('pageerror', e => console.log('[error]', e.message.slice(0, 300))); }
  await page.goto(`${server.resolvedUrls.local[0]}headless.html`);
  await page.waitForFunction(() => window.__galaxySession, null, { timeout: 120000 });
  // Views that ask for further modules: a developed look, film, more bands, a merger, the raw camera.
  const states = [{}, { obs: { presentMode: 1, look: 'signature' } }, { obs: { look: undefined, filmDevice: 'film_camera' } }, { obs: { filmDevice: 'telescope' }, survey: 'hst_true_halpha' }, { preset: 'antennae_merger' }];
  const NEEDED = ['dust march', 'hii-build', 'vt-fill (light)', 'look'];
  let last = -1;
  await page.waitForFunction(() => { const all = [...globalThis.__wgsl.keys()].join('\n'); return /fn ks_/.test(all) && /fn hb_march/.test(all); }, null, { timeout: 240000, polling: 500 }).catch(() => console.error('The dust march or the nebula build never asked for its shader.'));
  for (const s of states) {
    await page.evaluate(x => { const g = window.__galaxySession; if (x.preset) g.setScene({ preset: x.preset }); if (x.survey) g.setInstrument({ surveyPreset: x.survey }); if (x.obs) g.setInstrument({ obs: x.obs }); }, s).catch(e => console.log('state', JSON.stringify(s), String(e).split('\n')[0]));
    for (let quiet = 0; quiet < 6;) { await page.waitForTimeout(500); const n = await page.evaluate(() => globalThis.__wgsl.size); quiet = n === last ? quiet + 1 : 0; last = n; }
  }
  const mods = await page.evaluate(() => Promise.all(globalThis.__wgsl.values()));
  for (const m of mods) if (m.errors.length) { failed++; console.error(`FAILED ${m.label || m.code.slice(0, 60)}\n  ${m.errors.slice(0, 8).join('\n  ')}`); }
  const all = mods.map(m => m.code).join('\n'), dir = join(root, 'src/shaders');
  const missed = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.wgsl')).filter(f => {
    const names = [...readFileSync(join(dir, f), 'utf8').matchAll(/^\s*(?:@\w+(?:\([^)]*\))?\s*)*fn (\w+)/gm)].map(x => x[1]);
    return names.length && !names.some(n => new RegExp(`fn ${n}\\b`).test(all));
  });
  console.log(`${mods.length} modules compiled, ${failed} failed.`);
  for (const n of NEEDED) if (!mods.some(m => m.label === n)) { failed++; console.error(`Never compiled: ${n}`); }
  if (missed.length) console.log(`In no module here: ${missed.map(f => relative('.', f)).join(', ')}`);
} finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
