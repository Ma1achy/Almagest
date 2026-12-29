import { chromium } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { build, preview } from 'vite'
import { freePort } from '../free-port.mjs';
const T = process.env.TMPDIR
for (const [name, root] of Object.entries(JSON.parse(process.argv[2]))) {
  const dist = mkdtempSync(T + '/dist-'), cfg = { root, envDir: false, cacheDir: T + '/vite-' + name, configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false } }
  await build(cfg); const s = await preview({ ...cfg, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-webgpu-adapter=swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 320, height: 200 }, deviceScaleFactor: 1 }), bad = []
  p.on('console', m => { if (m.type() === 'error' || /wgsl|shader|valid/i.test(m.text())) bad.push(m.text().slice(0, 400)) }); p.on('pageerror', e => bad.push(e.message.slice(0, 400)))
  await p.addInitScript(() => { window.__n = [0, 0, 0]; const P = GPUDevice.prototype, f = P.createShaderModule
    P.createShaderModule = function (x) { const m = f.call(this, x); window.__n[0]++; m.getCompilationInfo().then(i => { for (const e of i.messages) if (e.type === 'error') { window.__n[1]++; console.error('WGSL', x.label, e.lineNum, e.message) } }); return m }
    for (const k of ['createComputePipelineAsync', 'createRenderPipelineAsync']) { const g = P[k]; P[k] = function (x) { return g.call(this, x).then(r => (window.__n[2]++, r)) } }
    for (const k of ['createComputePipeline', 'createRenderPipeline']) { const g = P[k]; P[k] = function (x) { window.__n[2]++; return g.call(this, x) } } })
  const t = Date.now(); let ok = true
  await p.goto(s.resolvedUrls.local[0]); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 420000 }).catch(e => { ok = false; bad.push(e.message.slice(0, 200)) })
  const info = await p.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return { adapter: a && [a.info.vendor, a.info.architecture, a.info.description], n: window.__n } })
  console.log(name, ok ? 'first frame drawn' : 'NO FRAME', Date.now() - t, 'ms', JSON.stringify(info), bad.slice(0, 6)); await b.close(); await s.close(); rmSync(dist, { recursive: true, force: true })
}
