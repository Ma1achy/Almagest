// node run.mjs <script.js> '<json args>' ... : one page load per args, under the GPU lock.
import { chromium } from 'playwright'
import { existsSync, mkdtempSync, readFileSync as read, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { createHash } from 'node:crypto'
import { buildId, guardPage, judge, mayStart, STOPPED } from '../gpu-safe/guard.mjs'
import { handMarch } from '../gpu-safe/hook.mjs'
const OUT = process.env.CC_OUT, T = process.env.TMPDIR, root = process.cwd(), here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ')
const [script, ...jobs] = process.argv.slice(2)
for (const x of ['raw', 'images']) mkdirSync(join(OUT, x), { recursive: true })
const SRC = Object.fromEntries(['build', 'compose', 'merge', 'warm'].map(n => [n, read(join(here, n + '.wgsl'), 'utf8')]))
SRC.read = read(join(root, 'src/shaders/photometric/dust-closure-read.wgsl'), 'utf8').replace(/^\/\/ #import .*$/m, read(join(root, 'src/shaders/photometric/dust-closure.wgsl'), 'utf8'))
const body = script === 'build' ? '' : read(join(here, 'page.js'), 'utf8') + '\n' + read(join(here, script), 'utf8')
// CC_DIST: a build made beforehand (run.mjs build), so the lock is not held for it and the tree can be edited meanwhile.
const made = process.env.CC_DIST, dist = made ?? mkdtempSync(join(T, 'dist-'))
const cfg = { root, envDir: false, cacheDir: join(T, 'vite'), configLoader: 'runner', logLevel: 'error', build: { outDir: dist, sourcemap: false }, plugins: [handMarch(), { name: 'cc', enforce: 'pre',
  buildStart() { for (const [f, n] of [['tests/motion-paths.ts', 'motion'], ['src/bench/scenarios.ts', 'scenarios'], ['src/rosse-core/camera.ts', 'cam']]) this.emitFile({ type: 'chunk', id: join(root, f), fileName: 'cc-' + n + '.js', preserveSignature: 'strict' }) },
  // Mean detector flux: shot noise would be counted as error.
  // A fine reference takes more steps than a drawn frame may.
  load(id) { if (process.env.CC_PLAIN) return // the app's own shaders, as shipped
    if (id.endsWith('/photometric/dust-volume-march.wgsl?raw')) { const a = read(id.split('?')[0], 'utf8'), b = a.replace(/const DV_MAX_STEPS: u32 = \d+u;/, 'const DV_MAX_STEPS: u32 = 65536u;'); if (a === b) throw Error('step hook'); return 'export default ' + JSON.stringify(b) }
    if (!id.endsWith('/photometric/sky-and-lensing.wgsl?raw')) return
    const a = read(id.split('?')[0], 'utf8'), b = a.replace('observed = detector_image(p_px,filtered.xyz);', 'observed = filtered.xyz;'); if (a === b) throw Error('detector hook'); return 'export default ' + JSON.stringify(b) } }] }
let server, browser, bad = 0; // CC_SOFT: drawn by the processor, small, through the CPU queue: neither the chip's guard nor its probes.
const soft = process.env.CC_SOFT === '1'; if (script !== 'build' && !soft) mayStart()
try {
  if (!made || script === 'build') await build({ ...cfg, build: { ...cfg.build, emptyOutDir: true } }); if (script === 'build') process.exit(0); server = await preview({ ...cfg, preview: { host: '127.0.0.1', port: 0 } })
  const served = buildId(dist)
  const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: [...(soft ? ['--use-webgpu-adapter=swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] : []), '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.CC_ARGS ?? '').split(' ').filter(Boolean)] })
  browser = await launch()
  const paced = !soft && !['mix.js', 'split.js', 'shellparts.js', 'frametime.js', 'parts.js', 'legs.js'].includes(script); let lost = false
  // One job at a share of the full size, in a page of its own. seen: what its pieces of work cost, for the probe.
  async function run(args, scale = 1) {
    const pose = [script.replace('.js', ''), args.view, args.track, args.tag].filter(Boolean).join('-'), key = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 8), tag = (scale < 1 ? `probe${100 * scale}-` : '') + pose, t0 = Date.now(), vw = soft ? args.size[0] / 2 : Math.round(1512 * scale), vh = soft ? args.size[1] / 2 : 2 * Math.floor(945 * scale / 2) + (scale === 1)
    const p = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 }), guard = soft ? { race: x => x } : await guardPage(p, { pace: paced, lane: process.env.GPU_LANE ?? 'transport', job: `${pose} ${key}`, build: served, probing: scale < 1 && scale, end: () => { if (!made) rmSync(dist, { recursive: true, force: true }); process.exit(STOPPED) } }); let seen = []
    if (scale < 1) args = { ...args, tag: 'probe' + (args.tag ?? ''), size: [2 * vw, 2 * vh], film: args.film && { ...args.film, n: 1, boxes: undefined } }
    // The app gives its graphics device 15 s to answer; drawn by the processor the shaders alone take longer.
    if (soft) await p.addInitScript(() => { const wait = window.setTimeout.bind(window); window.setTimeout = (f, t, ...a) => wait(f, t === 15000 ? 600000 : t, ...a) })
    // Every compute pipeline gets a name, and the march's own are seen by scripts that make variants of them in the same page (mix.js, age.js).
    await p.addInitScript(() => { if (!window.GPUDevice) return; const P = GPUDevice.prototype, m = P.createShaderModule, c = P.createComputePipeline, a = P.createComputePipelineAsync, code = new WeakMap(); window.__ks = []
      const named = x => ({ ...x, label: x.compute.entryPoint?.startsWith('ks_') ? 'dust march' : x.label || x.compute.entryPoint })
      P.createShaderModule = function (x) { const r = m.call(this, x); code.set(r, x.code); return r }; P.createComputePipeline = function (x) { if (x.compute.constants && 'KS_WALK' in x.compute.constants) window.__ks.push({ x, code: code.get(x.compute.module) }); return c.call(this, named(x)) }
      P.createComputePipelineAsync = function (x) { return a.call(this, named(x)) } })
    p.on('pageerror', e => console.log(tag, 'pageerror', e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('CC') || m.text().includes('[Rosse GPU]')) console.log(tag, m.text().slice(0, 1500)) })
    await p.exposeFunction('ccSave', (n, s) => writeFileSync(join(OUT, 'images', n), Buffer.from(s, 'base64')))
    await p.exposeFunction('ccHas', n => existsSync(join(OUT, 'images', n))) // a film that was cut goes on where it stopped
    await p.exposeFunction('ccPart', (s) => writeFileSync(join(OUT, 'raw', tag + '.json'), s))
    try {
      await p.goto(server.resolvedUrls.local[0] + (args.query ?? '')); await guard.race(p.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: soft ? 580000 : 300000 }))
      const res = await guard.race(p.evaluate(({ body, args, SRC }) => new Function('args', 'SRC', 'return (async()=>{' + body + '\n})()')(args, SRC), { body, args, SRC }))
      seen = await p.evaluate(() => window.paced?.costs?.() ?? []); if (!soft) { console.log(tag, 'pace', JSON.stringify(await guard.finish())); if (scale < 1) judge(seen, scale, { state: guard }) }
      writeFileSync(join(OUT, 'raw', tag + '.json'), JSON.stringify(res)); console.log(tag, 'done', ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    } catch (e) {
      // A lost device ends the whole job: others use the chip, and may have lost theirs with it.
      lost = !!guard.why || /PROBE|REFUSED/.test(e.message) || /external Instance|device lost|LOST|destroyed|GPU stop/i.test(e.message); bad++
      console.log(tag, 'FAILED', e.message.slice(0, 1500), lost ? execSync('sysctl -n vm.swapusage').toString().trim() : ''); throw e
    } finally { await p.close().catch(() => {}) }
    return seen
  }
  for (const j of jobs) {
    const args = JSON.parse(j)
    // First at a quarter and at half of the size. mix.js cuts its work itself, from eight rows on.
    try { if (args.probe) { delete args.probe; for (const k of [0.25, 0.5]) await run(args, k) } await run(args) } catch (e) { if (/PROBE/.test(e.message)) { bad++; console.log(e.message) } }
    if (lost) { console.log('the job ends here'); bad = STOPPED; break }
  }
} finally { await browser?.close(); await server?.close(); if (!made) rmSync(dist, { recursive: true, force: true }) }
process.exit(bad === STOPPED ? STOPPED : bad ? 1 : 0)
