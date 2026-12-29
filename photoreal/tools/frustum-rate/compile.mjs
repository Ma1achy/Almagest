// node compile.mjs : in the photoreal folder of any branch, on the CPU. Compiles the march and the shaders around it, assembled as the
// app assembles them, in Chrome with the software WebGPU adapter, and makes a pipeline of every entry point.
import { chromium } from 'playwright'
import { existsSync, readFileSync as read, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
const S = 'src/shaders/photometric/', r = 'src/photometric/_r.ts', t = 'tests/unit/_dump.test.ts', out = process.env.TMPDIR + '/compile.json'
const has = n => existsSync(S + n + '.wgsl'), names = ['dust-closure-march', 'dust-closure-read', 'dust-shells', 'dust-volume-spatial', 'dust-volume-layers', 'dust-volume-rate'].filter(has)
try {
  writeFileSync(r, read('src/photometric/renderer.ts', 'utf8').replace(/^function resolveShaderImports/m, 'export function resolveShaderImports'))
  writeFileSync(t, `import { test } from 'vitest'\nimport { writeFileSync } from 'node:fs'\nimport { resolveShaderImports as f } from '../../src/photometric/_r'\nimport { VT_SAMPLER_WGSL } from '../../src/photometric/volume/fill'\nimport march from '../../${S}dust-volume-march.wgsl?raw'\n`
    + names.map((n, i) => `import s${i} from '../../${S}${n}.wgsl?raw'\n`).join('')
    + `test('dump', () => { const m = f(march.replace('// #import ./volume/vt-sample.wgsl', '// #import ./dust-field.wgsl\\n' + VT_SAMPLER_WGSL)), o: Record<string, string> = { march: m }\n`
    + names.map((n, i) => `o['${n}'] = ${n === 'dust-closure-march' ? "m + '\\n' + " : ''}f(s${i})\n`).join('') + `writeFileSync(${JSON.stringify(out)}, JSON.stringify(o)) })\n`)
  execFileSync('npx', ['vitest', 'run', t], { stdio: ['ignore', 'ignore', 'inherit'] })
} finally { rmSync(r, { force: true }); rmSync(t, { force: true }) }
const codes = JSON.parse(read(out, 'utf8')), plain = codes.march.replace('const KS_WALK: bool = true;', 'const KS_WALK: bool = false;'); if (plain !== codes.march) codes['march without the walk'] = plain
const server = createServer((_, x) => { x.setHeader('content-type', 'text/html'); x.end('<!doctype html>') }).listen(0, '127.0.0.1'); await new Promise(f => server.on('listening', f))
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist', '--disable-crash-reporter'] })
let bad = 0
try {
  const p = await browser.newPage(); await p.goto('http://127.0.0.1:' + server.address().port)
  const res = await p.evaluate(async codes => {
    const a = await navigator.gpu.requestAdapter({ forceFallbackAdapter: true }), d = await a.requestDevice({ requiredFeatures: [...a.features], requiredLimits: { maxStorageBuffersPerShaderStage: a.limits.maxStorageBuffersPerShaderStage, maxStorageTexturesPerShaderStage: a.limits.maxStorageTexturesPerShaderStage } }), o = [[a.info.vendor + ' ' + a.info.architecture, []]]
    for (const [n, code] of Object.entries(codes)) {
      const module = d.createShaderModule({ code }), e = (await module.getCompilationInfo()).messages.filter(x => x.type === 'error').map(x => x.lineNum + ' ' + x.message + ' | ' + code.split('\n')[x.lineNum - 1])
      const entries = [...code.matchAll(/@compute[^{]*?fn\s+(\w+)/g)].map(x => x[1]).filter(x => n !== 'dust-closure-march' || x.startsWith('cl_'))
      if (!e.length) for (const entryPoint of entries) await d.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } }).catch(x => e.push(entryPoint + ': ' + x.message))
      o.push([n + ': ' + entries.join(' '), e.slice(0, 8)])
    } return o }, codes)
  for (const [n, e] of res) { bad += e.length; console.log(e.length ? 'FAILED' : 'ok', n); for (const x of e) console.log('   ', x.slice(0, 500)) }
} finally { await browser.close(); server.close() }
process.exit(bad ? 1 : 0)
