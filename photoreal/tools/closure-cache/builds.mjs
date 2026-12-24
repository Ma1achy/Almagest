// node builds.mjs '{"old":"<photoreal dir>","new":"<photoreal dir>"}' '<json args with script and build>' ... : several builds under one lock.
import { chromium } from 'playwright'
import { mkdtempSync, readFileSync as read, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { freePort } from '../free-port.mjs';
const OUT = process.env.CC_OUT, T = process.env.TMPDIR, here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [roots, ...jobs] = process.argv.slice(2), src = n => read(join(here, n), 'utf8'), sites = {}, dists = []
const SRC = Object.fromEntries(['build', 'compose', 'merge', 'warm'].map(n => [n, src(n + '.wgsl')]))
// GPU bytes held: made less destroyed, by label or format.
const memory = () => {
  const live = new Map(), B = { r8unorm: 1, rg8unorm: 2, r16float: 2, r16uint: 2, r16unorm: 2, rgba16float: 8, rgba16uint: 8, rg32float: 8, rg32uint: 8, rgba32float: 16, rgba32uint: 16 }, D = GPUDevice.prototype, ct = D.createTexture, cb = D.createBuffer
  const wrap = (P) => { const f = P.destroy; P.destroy = function () { live.delete(this); return f.call(this) } }; wrap(GPUTexture.prototype); wrap(GPUBuffer.prototype)
  D.createTexture = function (x) { const t = ct.call(this, x); let n = 0; for (let m = 0; m < t.mipLevelCount; m++) n += Math.max(1, t.width >> m) * Math.max(1, t.height >> m) * (t.dimension === '3d' ? Math.max(1, t.depthOrArrayLayers >> m) : t.depthOrArrayLayers) * (B[t.format] ?? 4); live.set(t, [x.label || t.format, n]); return t }
  D.createBuffer = function (x) { const b = cb.call(this, x); live.set(b, [x.label || 'buffer', x.size]); return b }
  window.__gpuBytes = () => { const by = {}; let total = 0; for (const [l, n] of live.values()) { by[l] = (by[l] ?? 0) + n; total += n } return { total, by: Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 24)) } }
}
let browser, bad = 0
try {
  for (const [name, root] of Object.entries(JSON.parse(roots))) {
    const dist = mkdtempSync(join(T, 'dist-')); dists.push(dist)
    const cfg = { root, envDir: false, cacheDir: join(T, 'vite-' + name), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [{ name: 'cc', enforce: 'pre',
      buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'cc-' + n + '.js', preserveSignature: 'strict' }) } }] }
    await build(cfg); sites[name] = await preview({ ...cfg, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
  }
  const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
  browser = await launch()
  for (const j of jobs) {
    const args = JSON.parse(j), tag = [args.script, args.view, args.tag].join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('CC')) console.log(tag, m.text().slice(0, 1200)) })
    await p.addInitScript(memory); await p.exposeFunction('ccSave', (n, s) => writeFileSync(join(OUT, 'images', n), Buffer.from(s, 'base64')))
    try {
      await p.goto(sites[args.build].resolvedUrls.local[0]); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 })
      const res = await p.evaluate(({ body, args, SRC }) => new Function('args', 'SRC', 'return (async()=>{' + body + '\n})()')(args, SRC), { body: src('page.js') + '\n' + src(args.script + '.js'), args, SRC })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) { bad++; console.log(tag, 'FAILED', e.message.slice(0, 1200)); await browser.close().catch(() => {}); browser = await launch() } finally { await p.close().catch(() => {}) }
  }
} finally { await browser?.close(); for (const s of Object.values(sites)) await s.close(); for (const d of dists) rmSync(d, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
