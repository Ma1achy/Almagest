// CC_BASE: a second photoreal dir, for jobs with "build":"base"; CC_BUILDS: more of them, {"name":"dir"}.
// node run.mjs <photoreal dir> '<json args with script>' ... : page loads of one unminified build under one lock, with Chrome traces.
import { chromium } from 'playwright'
import { mkdtempSync, readFileSync as read, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadavg } from 'node:os'
import { build, preview } from 'vite'
import { freePort } from '../free-port.mjs'
const OUT = process.env.CC_OUT, T = process.env.TMPDIR, here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [root, ...jobs] = process.argv.slice(2), roots = JSON.stringify({ now: root, ...(process.env.CC_BASE && { base: process.env.CC_BASE }), ...JSON.parse(process.env.CC_BUILDS || '{}') }), lib = here + '../closure-cache/', src = n => read(join(n.endsWith('.js') && n !== 'page.js' ? here : lib, n), 'utf8'), sites = {}, dists = []
const SRC = Object.fromEntries(['build', 'compose', 'merge', 'warm'].map(n => [n, src(n + '.wgsl')]))
// GPU bytes held: made less destroyed, by label or format.
const memory = () => {
  const live = new Map(), B = { r8unorm: 1, rg8unorm: 2, r16float: 2, r16uint: 2, r16unorm: 2, rgba16float: 8, rgba16uint: 8, rg32float: 8, rg32uint: 8, rgba32float: 16, rgba32uint: 16 }, D = GPUDevice.prototype, ct = D.createTexture, cb = D.createBuffer
  const wrap = (P) => { const f = P.destroy; P.destroy = function () { live.delete(this); return f.call(this) } }; wrap(GPUTexture.prototype); wrap(GPUBuffer.prototype)
  D.createTexture = function (x) { const t = ct.call(this, x); let n = 0; for (let m = 0; m < t.mipLevelCount; m++) n += Math.max(1, t.width >> m) * Math.max(1, t.height >> m) * (t.dimension === '3d' ? Math.max(1, t.depthOrArrayLayers >> m) : t.depthOrArrayLayers) * (B[t.format] ?? 4); live.set(t, [x.label || t.format, n]); return t }
  D.createBuffer = function (x) { const b = cb.call(this, x); live.set(b, [x.label || 'buffer', x.size]); return b }
  window.__gpuBytes = () => { const by = {}; let total = 0; for (const [l, n] of live.values()) { by[l] = (by[l] ?? 0) + n; total += n } return { total, by: Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 24)) } }
}
// A timing job (GPU_EXCLUSIVE) on a busy machine measures the machine: leave at once, before the lock is held for long.
const busy = () => process.env.GPU_EXCLUSIVE && loadavg()[0] >= 12 && (console.log('load', loadavg()[0].toFixed(0), 'is 12 or more: no timing'), true)
console.log('start', new Date().toTimeString().slice(0, 8), 'load', loadavg()[0].toFixed(1))
if (busy()) process.exit(75)
let browser, bad = 0
// Cut off (the lock's alarm, or a stop): the browser goes first, so that nothing uses the GPU outside the lock.
const cut = async n => { console.log('stopped by', n); setTimeout(() => process.exit(143), 5000); await browser?.close().catch(() => {}); for (const d of dists) rmSync(d, { recursive: true, force: true }); process.exit(143) }
for (const n of ['SIGALRM', 'SIGTERM', 'SIGINT', 'SIGHUP']) process.on(n, () => cut(n))
try {
  for (const [name, root] of Object.entries(JSON.parse(roots))) {
    const dist = mkdtempSync(join(T, 'dist-')); dists.push(dist)
    const cfg = { root, envDir: false, cacheDir: join(T, 'vite-' + name), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false, minify: false }, plugins: [{ name: 'cc', enforce: 'pre',
      buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'cc-' + n + '.js', preserveSignature: 'strict' }) } }] }
    await build(cfg); sites[name] = await preview({ ...cfg, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
  }
  const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-precise-memory-info', '--disable-backgrounding-occluded-windows'] })
  browser = await launch()
  for (const j of jobs) {
    if (busy()) { bad = 75; break }
    const args = JSON.parse(j), tag = [args.script, args.view, args.tag].join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('CC')) console.log(tag, m.text().slice(0, 1200)) })
    const cdp = await p.context().newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 })
    await p.exposeFunction('ccProfile', async (go, n) => { if (go) await cdp.send('Profiler.start'); else writeFileSync(join(OUT, 'raw', 'profile-' + n + '.json'), JSON.stringify((await cdp.send('Profiler.stop')).profile)) })
    await p.exposeFunction('ccTrace', async (go, n) => { if (go) await browser.startTracing(p, { categories: ['-*', 'blink.user_timing', 'v8', 'devtools.timeline', 'disabled-by-default-v8.gc', 'gpu', 'disabled-by-default-gpu.dawn', 'disabled-by-default-gpu.service'] }); else writeFileSync(join(OUT, 'raw', 'trace-' + n + '.json'), await browser.stopTracing()) }); await p.exposeFunction('ccSave', (n, s) => writeFileSync(join(OUT, 'images', n), Buffer.from(s, 'base64')))
    // Keeps the scene pass's source and bindings, so scene.js can rebuild it with parts switched off.
    await p.addInitScript(() => { const D = GPUDevice.prototype, m = D.createShaderModule, b = D.createBindGroup, c = D.createComputePipeline, k = window.__scene = { of: new Map() }, of = new WeakMap(), ask = GPUAdapter.prototype.requestDevice
      GPUAdapter.prototype.requestDevice = async function (x) { const y = await ask.call(this, x); y.addEventListener('uncapturederror', e => console.log('CC early GPUERR ' + e.error.message.slice(0, 1100))); return y }
      D.createShaderModule = function (x) { if (x.code.includes('fn scene_tiles(')) k.code = x.code; if (x.label === 'closure read') k.read = x.code; if (x.label === 'closure march') k.march = x.code; const y = m.call(this, x); first.set(y, x.label || x.code.match(/\/\/ *(.{8,50})/)?.[1] || 'main'); return y }
      const names = window.__pipes = new WeakMap(), first = new WeakMap(), called = x => { const s = x.compute ?? x.vertex, e = s.entryPoint; return e && e !== 'main' ? e : first.get(s.module) ?? 'main' }
      for (const f of ['createComputePipelineAsync', 'createRenderPipelineAsync', 'createRenderPipeline']) { const g = D[f]; D[f] = function (x) { const y = g.call(this, x), n = called(x); if (y.then) return y.then(z => (names.set(z, n), z)); names.set(y, n); return y } }
      D.createComputePipeline = function (x) { const y = c.call(this, x); names.set(y, called(x)); const n = { scene_tiles: 'scene', sky_cells_pass: 'cells', field_knots: 'knots', field_tests: 'tests' }[x.compute.entryPoint] ?? (called(x) === 'closure read' && 'pages')
        if (n) { const g = y.getBindGroupLayout; y.getBindGroupLayout = i => { const l = g.call(y, i); of.set(l, n); return l } } return y }
      D.createBindGroup = function (x) { const e = [...x.entries], n = of.get(x.layout); if (n) k[n] = e; const g = b.call(this, { ...x, entries: e }); if (n) k.of.set(g, e); return g } })
    try {
      await p.goto(sites[args.build ?? 'now'].resolvedUrls.local[0]); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 })
      const res = await p.evaluate(({ body, args, SRC }) => new Function('args', 'SRC', 'return (async()=>{' + body + '\n})()')(args, SRC), { body: src('page.js') + '\n' + src(args.script + '.js'), args, SRC })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s, load', loadavg()[0].toFixed(1))
    } catch (e) { bad++; console.log(tag, 'FAILED', e.message.slice(0, 1200)); await browser.close().catch(() => {}); browser = await launch() } finally { await p.close().catch(() => {}) }
  }
} finally { await browser?.close(); for (const s of Object.values(sites)) await s.close(); for (const d of dists) rmSync(d, { recursive: true, force: true }) }
process.exit(bad === 75 ? 75 : bad ? 1 : 0)
