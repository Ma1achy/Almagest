// node compile.mjs [photoreal dir]: the shaders of the dust, its pages and the scene pass compiled, and their pipelines made, by Chrome's
// software WebGPU. It takes seconds and no GPU, and finds what the offline check (tools/validate-wgsl.mjs) lets through.
import { chromium } from 'playwright'
import { readFileSync as read } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
const root = join(process.argv[2] ?? '.', 'src/shaders/photometric')
const load = (f, seen = new Set()) => seen.has(f) ? '' : (seen.add(f), read(f, 'utf8').replace(/^\s*\/\/ #import (\S+).*$/gm, (_, p) => load(join(dirname(f), p), seen)))
const units = [
  { name: 'page reader', files: ['dust-closure-read.wgsl'], entries: ['main'] },
  { name: 'dust march', files: ['dust-volume-march.wgsl'], entries: ['light_froxel'] },
  { name: 'page march', files: ['dust-volume-march.wgsl', 'dust-closure-march.wgsl'], entries: ['cl_build'] },
  { name: 'scene pass', files: ['scene-tiles.wgsl'], entries: [] },
].map(u => { const seen = new Set(); return { ...u, code: u.files.map(f => load(join(root, f), seen)).join('\n') } })
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>compile</title>') }); await new Promise(f => server.listen(0, '127.0.0.1', f))
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'] }); let bad = 0
const stop = setTimeout(async () => { console.log('over 90 s: stopped'); await browser.close(); process.exit(1) }, 9e4)
try {
  const p = await browser.newPage(); await p.goto('http://127.0.0.1:' + server.address().port)
  for (const u of units) {
    const out = await p.evaluate(async ({ code, entries }) => {
      const dev = window.dev ??= await (await navigator.gpu.requestAdapter()).requestDevice(), m = dev.createShaderModule({ code }), lines = code.split('\n')
      const errors = (await m.getCompilationInfo()).messages.filter(x => x.type === 'error').map(x => x.message + ' :: ' + lines[x.lineNum - 1])
      if (!errors.length) for (const e of entries) await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint: e } }).catch(x => errors.push(e + ': ' + x.message))
      return errors }, u)
    bad += out.length; console.log(u.name, out.length ? 'FAILED' : 'compiles', out.map(x => '\n  ' + x.slice(0, 500)).join(''))
  }
} finally { clearTimeout(stop); await browser.close(); server.close() }
process.exit(bad ? 1 : 0)
