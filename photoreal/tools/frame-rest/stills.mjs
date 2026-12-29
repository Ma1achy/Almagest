// node run.mjs <script.js> '<json args>' ... : one page load per args, under the GPU lock.
import { chromium } from 'playwright'
import { existsSync, mkdtempSync, readFileSync as read, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { freePort } from '../free-port.mjs'
const OUT = process.env.CC_OUT, T = process.env.TMPDIR, root = process.cwd(), here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [script, ...jobs] = process.argv.slice(2)
for (const x of ['raw', 'images']) mkdirSync(join(OUT, x), { recursive: true })
const SRC = Object.fromEntries(['build', 'compose', 'merge', 'warm'].map(n => [n, read(join(here, '../closure-cache', n + '.wgsl'), 'utf8')]))
if (existsSync(join(root, 'src/shaders/photometric/dust-closure-read.wgsl'))) SRC.read = read(join(root, 'src/shaders/photometric/dust-closure-read.wgsl'), 'utf8').replace(/^\/\/ #import .*$/m, read(join(root, 'src/shaders/photometric/dust-closure.wgsl'), 'utf8'))
const body = read(join(here, '../closure-cache/page.js'), 'utf8') + '\n' + read(join(here, script), 'utf8')
const dist = mkdtempSync(join(T, 'dist-'))
const cfg = { root, envDir: false, cacheDir: join(T, 'vite'), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [{ name: 'cc', enforce: 'pre',
  buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'cc-' + n + '.js', preserveSignature: 'strict' }) },
  // Mean detector flux: shot noise would be counted as error.
  // CC_CELLS: another number of light cells across the view.
  load(id) { if (process.env.CC_CELLS && id.endsWith('/photometric/dust-volume.ts')) { const a = read(id, 'utf8'), b = a.replace('cells: 48,', `cells: ${process.env.CC_CELLS},`); if (a === b) throw Error('cells hook'); return b }
    // CC_STEPS: another limit on a ray's steps, for stills marched in finer ones.
    if (process.env.CC_STEPS && id.endsWith('/photometric/dust-volume-march.wgsl?raw')) { const a = read(id.split('?')[0], 'utf8'), b = a.replace('DV_MAX_STEPS: u32 = 1024u', `DV_MAX_STEPS: u32 = ${process.env.CC_STEPS}u`); if (a === b) throw Error('steps hook'); return 'export default ' + JSON.stringify(b) }
    if (!id.endsWith('/photometric/sky-and-lensing.wgsl?raw')) return
    const a = read(id.split('?')[0], 'utf8'), b = a.replace('observed = detector_image(p_px,filtered.xyz);', 'observed = filtered.xyz;'); if (a === b) throw Error('detector hook'); return 'export default ' + JSON.stringify(b) } }] }
let server, browser, bad = 0
try {
  await build(cfg); server = await preview({ ...cfg, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
  const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.CC_ARGS ?? '').split(' ').filter(Boolean)] })
  browser = await launch()
  for (const j of jobs) for (let again = 1, turn = 0; again && turn < 3; turn++) {
    again = 0
    const args = JSON.parse(j), tag = [script.replace('.js', ''), args.view, args.track, args.tag].filter(Boolean).join('-'), t0 = Date.now()
    const p = await browser.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('CC')) console.log(tag, m.text().slice(0, 1500)) })
    await p.exposeFunction('ccSave', (n, s) => writeFileSync(join(OUT, 'images', n), Buffer.from(s, 'base64')))
    await p.exposeFunction('ccPart', (s) => writeFileSync(join(OUT, 'raw', tag + '.json'), s))
    try {
      await p.goto(server.resolvedUrls.local[0] + (args.query ?? '')); await p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 120000 })
      const res = await p.evaluate(({ body, args, SRC }) => new Function('args', 'SRC', 'return (async()=>{' + body + '\n})()')(args, SRC), { body, args, SRC })
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) {
      // macOS ends a command buffer that runs too long, and Chrome's GPU process with it: a new browser, up to three times.
      again = /external Instance|device lost|LOST|destroyed/i.test(e.message); if (!again || turn === 2) bad++
      console.log(tag, 'FAILED', e.message.slice(0, 1500), again ? execSync('sysctl -n vm.swapusage').toString().trim() : '')
    } finally { await p.close().catch(() => {}) }
    if (again) { await browser.close().catch(() => {}); browser = await launch() }
  }
} finally { await browser?.close(); await server?.close(); rmSync(dist, { recursive: true, force: true }) }
process.exit(bad ? 1 : 0)
