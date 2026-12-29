// Runs ONE packed step alone, in software, with the inputs it had (a take with `pack`): node tools/debug/run.mjs DIR STEP ...
//   --at x,y[,z]     one pixel of a draw, or one invocation of a dispatch: only its workgroup is sent
//   --trace f,g      every let, var, assignment and return of these functions at that place ('*': of all that is reached)
//   --say 'x @ y'    the value of the expression x after the statement that holds the text y (or is on line y); may be given often
//   --bad number      no place given: the whole step, and the lines where a value first is no finite number, with their pixels ('below': or below nothing;
//                    best with --say, for much is rightly below nothing). It sees what pack_light hides
//   --cpu 1          with --at: the interpreter on the processor, no browser; slower, and a second opinion
//   --with FILE      another WGSL text in place of the packed one, to try a cure on the same inputs
//   --draw n         which draw of a render step (0)     --out DIR   the outputs as pictures     --rows n   lines told (400)     --json FILE
// Without --at the whole step runs and its outputs are compared with those of the take.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { softBrowser } from '../soft-browser.mjs'
import { begins, instrument, ROWS, told, WIDE } from './probe.mjs'
import { Take, picture, png, texels } from './read.mjs'
import { TEXEL } from './wgsl.mjs'

const args = [], opt = { say: [] }; for (let a = process.argv.slice(2); a.length;) { const x = a.shift(); if (!x.startsWith('--')) args.push(x); else if (x === '--say') opt.say.push(a.shift()); else opt[x.slice(2)] = a.shift() }
const [dir, which] = args; if (!which) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2) }
const T = new Take(dir), pack = T.packs.find(p => /^\d+$/.test(which) ? p.step === +which : new RegExp(which, 'i').test(T.steps[p.step].name)); if (!pack) throw Error(`No such pack. Packed: ${T.packs.map(p => `${p.step} ${T.steps[p.step].name}`).join('; ') || 'nothing'}`)
const step = T.steps[pack.step], n = x => typeof x !== 'number' ? String(x) : Number.isInteger(x) && Math.abs(x) < 1e7 ? String(x) : x.toPrecision(6)
const k = +(opt.draw ?? 0), draw = step.draws?.[k], pipe = pack.pipe ?? pack.draws[k], binds = draw?.binds ?? step.binds, stage = pipe.compute ? 'compute' : 'fragment', main = pipe[stage]
const copies = T.copies.filter(c => c.step === step.i && c.why === 'before' && c.file), at = opt.at?.split(',').map(Number)
const group = Math.max(0, ...binds.map(b => b.group)), codes = {}; for (const s of ['compute', 'vertex', 'fragment']) if (pipe[s]) codes[pipe[s].module] = T.text(pipe[s].module)
if (opt.with) codes[main.module] = readFileSync(opt.with, 'utf8')
const probe = (at || opt.bad) && instrument(codes[main.module], { stage, entry: main.entry, at, bad: opt.bad, groups: step.groups, trace: opt.trace?.split(',') ?? (opt.say.length ? [] : [opt.bad ? '*' : main.entry]), says: opt.say, group })
if (probe) codes[`${main.module}+`] = probe.code()

const wanted = new Set([...binds.filter(b => b.how !== 'not used' && b.thing), ...step.targets, ...(draw?.vertex ?? []).filter(Boolean), draw?.index, step.indirect, ...(draw?.args ?? [])].filter(x => x?.thing).map(b => b.thing))
const things = [...wanted].map(id => { const c = copies.find(c => c.thing === id); return { ...T.of.get(id), parts: c?.parts, file: c?.file } })
for (const t of things) if (!t.file && !step.targets.some(x => x.thing === t.id && x.load === 'clear')) console.log(`EMPTY: ${t.label} was not copied (${T.copies.find(c => c.thing === t.id && c.missing)?.missing ?? 'no copy'}), it is all zeros here`)
const job = { pipe, stage, group, binds, targets: step.targets, draw, groups: probe?.one ? [1, 1, 1] : step.groups, indirect: !probe?.one && step.indirect, viewport: step.viewport, scissor: at && stage === 'fragment' ? [at[0], at[1], 1, 1] : step.scissor, things, codes, probed: probe ? `${main.module}+` : null, words: 1 + ROWS * WIDE, outs: [...new Set([...binds.filter(b => /write/.test(b.how)), ...step.targets].map(b => b.thing))] }

/** In the page: makes everything again, runs it, and gives back what was written. */
async function again(job) {
  const adapter = await navigator.gpu.requestAdapter(), limits = {}; for (const l in GPUSupportedLimits.prototype) if (typeof adapter.limits[l] === 'number' && !/^(min|maxInterStageShaderComponents)/.test(l)) limits[l] = adapter.limits[l]
  const d = globalThis.dev ??= await adapter.requestDevice({ requiredFeatures: [...adapter.features], requiredLimits: limits }), said = []
  d.addEventListener('uncapturederror', e => said.push(e.error.message)); let lost = ''; d.lost.then(i => { lost = i.message || i.reason })
  const get = async f => (await fetch('/' + f)).arrayBuffer(), made = {}, V = { COMPUTE: 4, VERTEX: 1, FRAGMENT: 2 }
  // ---- the texts, first: a probe's types are found by what the compiler refuses
  const modules = {}
  for (const [id, code] of Object.entries(job.codes)) { const m = modules[id] = d.createShaderModule({ code, label: id }), bad = (await m.getCompilationInfo()).messages.filter(x => x.type === 'error').map(x => ({ line: x.lineNum, message: x.message, text: code.split('\n')[x.lineNum - 1]?.slice(0, x.linePos) })); if (bad.length) return { refused: { id, bad } } }
  if (job.only) return { fine: true }
  for (const t of job.things) {
    if (t.kind === 'buffer') { const b = made[t.id] = d.createBuffer({ label: t.label, size: Math.ceil(t.size / 4) * 4, usage: t.usage & ~3 | 12 }); if (t.file) d.queue.writeBuffer(b, t.parts[0].at, await get(t.file)); continue }
    const x = made[t.id] = d.createTexture({ label: t.label, size: t.size, format: t.format, mipLevelCount: t.mips, dimension: t.dimension, sampleCount: t.samples, usage: t.usage & ~0x20 | 3, viewFormats: t.viewFormats })
    if (!t.file) continue; const data = await get(t.file); if (/^depth32/.test(t.format)) { said.push(`${t.label}: a depth texture cannot be filled here, it is zero`); continue }
    for (const p of t.parts) d.queue.writeTexture({ texture: x, mipLevel: p.mip }, data, { offset: p.from, bytesPerRow: p.row, rowsPerImage: p.h }, [p.w, p.h, p.d])
  }
  const st = k => job.pipe[k] && { module: modules[job.probed && k === job.stage ? job.probed : job.pipe[k].module], entryPoint: job.pipe[k].entry, constants: job.pipe[k].constants }, auto = job.pipe.layouts === 'auto', vis = V[job.stage.toUpperCase()]
  const layouts = auto ? null : job.pipe.layouts.map((entries, i) => d.createBindGroupLayout({ entries: [...entries, ...job.probed && i === job.group ? [{ binding: 900, visibility: vis, buffer: { type: 'storage' } }] : []] })), layout = auto ? 'auto' : d.createPipelineLayout({ bindGroupLayouts: layouts })
  const pipe = job.stage === 'compute' ? await d.createComputePipelineAsync({ layout, compute: st('compute') }) : await d.createRenderPipelineAsync({ layout, vertex: { ...st('vertex'), buffers: job.pipe.vertex.buffers }, fragment: { ...st('fragment'), targets: job.pipe.fragment.targets }, primitive: job.pipe.primitive, depthStencil: job.pipe.depthStencil, multisample: job.pipe.multisample })
  const words = job.probed && d.createBuffer({ size: 4 * job.words, usage: 0x8c }), last = Math.max(-1, ...job.binds.map(b => b.group)), groups = []
  for (let g = 0; g <= Math.max(last, job.probed ? job.group : -1); g++) {
    const entries = job.binds.filter(b => b.group === g && (!auto || b.how !== 'not used')).map(b => {
      if (b.sampler) return { binding: b.binding, resource: d.createSampler(b.sampler) }
      let x = made[b.thing]
      // Bound and never touched: one of its kind, small and empty.
      if (!x) { const l = b.layout ?? job.pipe.layouts[g]?.find(e => e.binding === b.binding); if (l?.buffer) return { binding: b.binding, resource: { buffer: d.createBuffer({ size: Math.max(256, b.size ?? 256), usage: 0xc8 }) } }
        const dim = l?.texture?.viewDimension ?? l?.storageTexture?.viewDimension ?? '2d', kind = l?.texture?.sampleType, n = dim === 'cube' ? 6 : 1
        const y = d.createTexture({ size: [1, 1, n], dimension: dim === '3d' ? '3d' : '2d', format: l?.storageTexture?.format ?? (kind === 'uint' ? 'r32uint' : kind === 'sint' ? 'r32sint' : kind === 'depth' ? 'depth32float' : 'rgba8unorm'), usage: l?.storageTexture ? 8 : 4 }); return { binding: b.binding, resource: y.createView({ dimension: dim }) } }
      return { binding: b.binding, resource: x instanceof GPUBuffer ? { buffer: x, offset: b.offset, size: b.size } : x.createView(b.view) }
    })
    if (job.probed && g === job.group) entries.push({ binding: 900, resource: { buffer: words } })
    groups.push(entries.length || !auto && layouts[g] ? d.createBindGroup({ layout: auto ? pipe.getBindGroupLayout(g) : layouts[g], entries }) : null)
  }
  const e = d.createCommandEncoder(), moved = g => auto ? [] : (job.pipe.layouts[g] ?? []).filter(x => x.buffer?.hasDynamicOffset).map(() => 0), bind = p => groups.forEach((g, i) => { if (g) p.setBindGroup(i, g, moved(i)) }), t0 = performance.now()
  if (job.stage === 'compute') { const p = e.beginComputePass(); p.setPipeline(pipe); bind(p); if (job.indirect) p.dispatchWorkgroupsIndirect(made[job.indirect.thing], job.indirect.at); else p.dispatchWorkgroups(...job.groups); p.end() }
  else {
    const z = job.targets.find(t => t.depth), stencil = z && /stencil/.test(job.things.find(t => t.id === z.thing).format)
    const p = e.beginRenderPass({ colorAttachments: job.targets.filter(t => !t.depth && !t.resolve).map(t => ({ view: made[t.thing].createView(t.view), loadOp: t.load, storeOp: 'store', clearValue: t.clear })), depthStencilAttachment: z && { view: made[z.thing].createView(z.view), depthReadOnly: z.readOnly, ...!z.readOnly && { depthLoadOp: z.load, depthStoreOp: 'store', depthClearValue: z.clear[0] }, ...stencil && { stencilLoadOp: 'clear', stencilStoreOp: 'store' } } })
    p.setPipeline(pipe); bind(p); if (job.viewport) p.setViewport(...job.viewport); if (job.scissor) p.setScissorRect(...job.scissor)
    job.draw.vertex.forEach((v, i) => { if (v) p.setVertexBuffer(i, made[v.thing], v.at) }); if (job.draw.index) p.setIndexBuffer(made[job.draw.index.thing], job.draw.index.format, job.draw.index.at)
    p[job.draw.name](...job.draw.args.map(a => a?.thing ? made[a.thing] : a)); p.end()
  }
  const reads = [], back = (size, f) => { const b = d.createBuffer({ size, usage: 9 }); f(b); reads.push(b); return reads.length - 1 }, row = 16 << 0, outs = []
  if (words) back(4 * job.words, b => e.copyBufferToBuffer(words, 0, b, 0, 4 * job.words))
  for (const id of job.outs) { const t = job.things.find(t => t.id === id), parts = job.sizes[id]; if (!parts) continue; const size = parts.reduce((s, p) => s + p.size, 0); outs.push({ id, k: back(size, b => t.kind === 'buffer' ? e.copyBufferToBuffer(made[id], parts[0].at, b, 0, size) : parts.forEach(p => e.copyTextureToBuffer({ texture: made[id], mipLevel: p.mip }, { buffer: b, offset: p.from, bytesPerRow: p.row, rowsPerImage: p.h }, [p.w, p.h, p.d]))) }) }
  d.queue.submit([e.finish()]); await d.queue.onSubmittedWorkDone(); const ms = performance.now() - t0
  const bytes = async b => { await b.mapAsync(1); let s = ''; const u = new Uint8Array(b.getMappedRange()); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
  const all = []; for (const b of reads) { if (lost) break; all.push(await bytes(b)) }
  return { ms, said, lost, probe: words ? all[0] : null, outs: outs.map(o => ({ id: o.id, data: all[o.k] })), storage: adapter.limits.maxStorageBuffersPerShaderStage }
}

/** One line for each value, bad ones marked: gives nothing back. */
function lines(rows) { const most = +(opt.rows ?? 400); let odd = false; for (const [i, q] of rows.entries()) { const f = q.values.some(v => typeof v === 'number' && !Number.isFinite(v)); if (i < most || f && !odd) console.log(`${String(q.line).padStart(6)} ${q.fn}: ${q.name} = ${q.values.map(n).join(' ')}${f && !odd ? '   <<< the first that is no finite number' : ''}`); odd ||= f } if (opt.json) writeFileSync(opt.json, JSON.stringify(rows)) }
if (opt.cpu) {
  if (stage !== 'compute' || !at) throw Error('--cpu runs one place of a compute step: give --at')
  const { interpret } = await import('./interp.mjs'), tight = (t, c, b) => c.parts.map(p => { const px = TEXEL[t.format], o = new Uint8Array(p.w * px * p.h * p.d); for (let y = 0; y < p.h * p.d; y++) o.set(b.subarray(p.from + y * p.row, p.from + y * p.row + p.w * px), y * p.w * px); return o })
  const inputs = binds.filter(b => b.how !== 'not used').map(b => {
    if (b.sampler) return { ...b }; const t = T.of.get(b.thing), c = copies.find(c => c.thing === b.thing)
    if (t.kind === 'buffer') { const o = new Uint8Array(b.size); if (c) { const d = T.bytes(c), from = b.offset - c.parts[0].at; o.set(d.subarray(from, from + b.size)) } return { group: b.group, binding: b.binding, buffer: o } }
    return { group: b.group, binding: b.binding, size: t.size, format: t.format, mips: t.mips, dimension: t.dimension, view: b.view, texture: c ? tight(t, c, T.bytes(c)) : Array.from({ length: t.mips }, (_, m) => new Uint8Array(TEXEL[t.format] * Math.max(1, t.size[0] >> m) * Math.max(1, t.size[1] >> m) * t.size[2])) }
  })
  const t0 = performance.now(), r = interpret(codes[main.module], { entry: main.entry, at, groups: step.groups, trace: opt.trace?.split(','), constants: main.constants, inputs }); console.log(`${step.i} ${step.name} at ${at}, on the processor in ${(performance.now() - t0).toFixed(0)} ms: ${r.rows.length} values`); for (const s of r.said) console.log('SAID', s); lines(r.rows); process.exit(r.said.length ? 1 : 0)
}
const browser = await softBrowser(chromium); let bad = 0
try {
  const page = await browser.newPage(); page.setDefaultTimeout(0); page.on('console', m => { if (!/parsing WGSL/.test(m.text())) console.log('page:', m.text().slice(0, 500)) })
  await page.route('http://localhost/**', r => { const f = new URL(r.request().url()).pathname.slice(1); return f.startsWith('data/') ? r.fulfill({ contentType: 'application/octet-stream', body: readFileSync(join(dir, f)) }) : r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }) }); await page.goto('http://localhost/run')
  job.sizes = Object.fromEntries(job.outs.map(id => [id, T.copies.find(c => c.step === step.i && c.why === 'after' && c.thing === id)?.parts]))
  if (probe) { let tries = 0; for (;; tries++) { const x = await page.evaluate(again, { ...job, only: true, codes: { probe: codes[job.probed] } }); if (x.fine) break; const b = x.refused.bad[0]; if (tries > 900 || !probe.learn({ message: b.message, text: b.text })) throw Error(`The probed text is refused: ${b.line}: ${b.message} | ${b.text.slice(-200)}`); codes[job.probed] = probe.code() } console.log(`${probe.sites.filter(s => !s.gone).length} places are told, ${tries} types asked of the compiler${probe.sites.some(s => s.gone) ? `; not told, no number: ${probe.sites.filter(s => s.gone).map(s => `${s.name} line ${s.line}`).slice(0, 20).join(', ')}` : ''}`) }
  const r = await page.evaluate(again, job); if (r.refused) throw Error(`Refused by the compiler: ${r.refused.bad.map(b => `${b.line}: ${b.message}`).join('\n')}`)
  console.log(`${step.i} ${step.name}: ran in ${r.ms.toFixed(0)} ms${r.lost ? `, DEVICE LOST: ${r.lost}` : ''}`); for (const s of r.said) { console.log('SAID', s.slice(0, 1500)); bad++ }
  if (opt.bad && r.probe) {
    const b = Buffer.from(r.probe, 'base64'), t = told(new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), probe.sites), l = begins(t.rows); console.log(`${t.all} bad values${t.all > t.rows.length ? ` (only the first ${t.rows.length} were kept)` : ''}, in ${l.reduce((s, x) => s + x.pixels, 0)} pixels; where they begin:`)
    for (const x of l.slice(0, 30)) console.log(`${String(x.line).padStart(6)} ${x.fn}: ${x.name} = ${x.values.map(n).join(' ')} at ${x.first}, ${x.pixels} pixels`)
  } else if (probe && r.probe) {
    const b = Buffer.from(r.probe, 'base64'), t = told(new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), probe.sites); console.log(`at ${at}: ${t.all} values${t.all ? '' : ' (this place was never drawn)'}`)
    lines(t.rows)
  }
  for (const o of r.outs) {
    const t = T.of.get(o.id), c = T.copies.find(c => c.step === step.i && c.why === 'after' && c.thing === o.id), a = Buffer.from(o.data, 'base64'), mine = new Uint8Array(a.buffer.slice(a.byteOffset, a.byteOffset + a.length)), was = T.bytes(c)
    if (t.kind === 'buffer' && !at) { let q = 0; for (let i = 0; i < was.length; i++) if (was[i] !== mine[i]) q++; console.log(`${t.label}: ${q} of ${was.length} bytes differ from the take`); continue }
    if (t.kind === 'buffer') continue
    const x = texels(mine, t.format, c.parts[0]), y = texels(was, t.format, c.parts[0])
    if (at) { const i = (at[1] * x.w + at[0]) * x.c; if (at[0] < x.w && at[1] < x.h) console.log(`${t.label} there: ${Array.from(x.v.subarray(i, i + x.c)).map(n).join(' ')}, in the take ${Array.from(y.v.subarray(i, i + x.c)).map(n).join(' ')}`) }
    else { let most = 0, q = 0, top = 0; for (let i = 0; i < x.v.length; i++) { const e = Math.abs(x.v[i] - y.v[i]); if (e > 0 || e !== e && Number.isNaN(x.v[i]) !== Number.isNaN(y.v[i])) q++; if (e > most) most = e; top = Math.max(top, Math.abs(y.v[i]) || 0) } console.log(`${t.label}: ${(100 * q / x.v.length).toFixed(2)}% of the numbers differ from the take, by ${n(most)} at most (largest number there ${n(top)})`) }
    if (opt.out && !at) { mkdirSync(opt.out, { recursive: true }); const f = join(opt.out, `${step.i}-${t.label.replace(/\W+/g, '-')}.png`), p = picture(x); writeFileSync(f, png(p.rgb, p.w, p.h)); console.log(f) }
  }
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
