// Page side of the debugging tools: sees every pass that is recorded, copies what a step read or wrote, and packs one step with its inputs.
// Put into a page before its own scripts, and after ../gpu-safe/paced.js where that is used: it wraps the encoders that paced.js hands out,
// so the guard still cuts and times all of it. Until `look.take` runs it only keeps notes of what is made.
//
// While a take runs, compute passes are split, one dispatch a pass: only so can the state between two dispatches be copied. The order stays;
// the engine's own stamps of such a pass cover its first dispatch only. WGSL and TEXEL come from wgsl.mjs (inside.mjs).
(() => {
  const { read, used, entries } = WGSL(), set = Object.assign({ canvas: false }, globalThis.LOOK)
  const about = new WeakMap(), lists = { texture: [], buffer: [] }
  let last = 0, taking = null
  const caller = () => { for (const l of (new Error().stack ?? '').split('\n').slice(2)) { if (/look|paced|[tT]racker|\bTap\b|GPUDevice|<anonymous>:\d/.test(l)) continue; const n = /at (?:async )?(?:new )?([\w$.]+) \(/.exec(l)?.[1] ?? /([\w-]+\.[cm]?[jt]s)/.exec(l)?.[1]; if (n) return 'by ' + n } return 'unnamed' }
  const note = (x, o) => { about.set(x, { id: ++last, ...o }); return x }
  const wrap = (C, name, f) => { const old = C?.prototype[name]; if (old) C.prototype[name] = function (...a) { return f.call(this, old, ...a) } }
  const sizeOf = s => s?.[Symbol.iterator] ? [...s, 1, 1].slice(0, 3) : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1]

  // ---- what is made
  wrap(GPUDevice, 'createShaderModule', function (old, d) { return note(old.call(this, d), { label: d.label ?? '', code: d.code }) })
  wrap(GPUDevice, 'createBuffer', function (old, d) {
    const map = d.usage & 3, b = old.call(this, map ? d : { ...d, usage: d.usage | 4 })
    lists.buffer.push(new WeakRef(b)); return note(b, { kind: 'buffer', label: d.label || caller(), size: d.size, usage: d.usage, copy: !map })
  })
  wrap(GPUDevice, 'createTexture', function (old, d) {
    const free = !(d.usage & 0x20), samples = d.sampleCount ?? 1, t = old.call(this, free ? { ...d, usage: d.usage | 1 } : d)
    lists.texture.push(new WeakRef(t)); return note(t, { kind: 'texture', label: d.label || caller(), size: sizeOf(d.size), format: d.format, mips: d.mipLevelCount ?? 1, dimension: d.dimension ?? '2d', samples, usage: d.usage, viewFormats: [...d.viewFormats ?? []], copy: free && samples === 1 && !!TEXEL[d.format] })
  })
  wrap(GPUTexture, 'createView', function (old, d) {
    if (!about.has(this)) note(this, { kind: 'texture', label: 'canvas', size: [this.width, this.height, 1], format: this.format, mips: 1, dimension: '2d', samples: 1, usage: this.usage, viewFormats: [], copy: !!(this.usage & 1) })
    return note(old.call(this, d), { kind: 'view', of: this, d: { ...d, label: undefined } })
  })
  wrap(GPUDevice, 'createSampler', function (old, d) { return note(old.call(this, d), { kind: 'sampler', d: { ...d, label: undefined } }) })
  wrap(GPUDevice, 'createBindGroupLayout', function (old, d) { return note(old.call(this, d), { entries: [...d.entries] }) })
  wrap(GPUDevice, 'createPipelineLayout', function (old, d) { return note(old.call(this, d), { groups: [...d.bindGroupLayouts] }) })
  wrap(GPUDevice, 'createBindGroup', function (old, d) { return note(old.call(this, d), { label: d.label ?? '', layout: d.layout, entries: [...d.entries] }) })
  const texts = new WeakMap(), textOf = m => { let r = texts.get(m); if (!r) texts.set(m, r = read(about.get(m).code)); return r }
  const entryOf = (s, stage) => s.entryPoint ?? entries(textOf(s.module), stage)[0]
  const STAGES = ['compute', 'vertex', 'fragment']
  for (const n of ['createComputePipeline', 'createRenderPipeline']) {
    wrap(GPUDevice, n, function (old, d) { return note(old.call(this, d), { d }) })
    wrap(GPUDevice, n + 'Async', async function (old, d) { return note(await old.call(this, d), { d }) })
  }
  const nameOf = p => { const d = about.get(p)?.d; if (!d) return 'unknown'; const k = d.compute ? 'compute' : d.fragment ? 'fragment' : 'vertex'; return `${about.get(d[k].module)?.label || 'unnamed'}/${entryOf(d[k], k)}` }
  /** What a pipeline can touch: [{ group, binding, name, type, how }]. */
  const touched = p => { const a = about.get(p); return a.touched ??= [...new Map(STAGES.filter(k => a.d[k]).flatMap(k => used(textOf(a.d[k].module), entryOf(a.d[k], k))).map(b => [`${b.group}:${b.binding}`, b])).values()] }
  if (globalThis.GPUCanvasContext) {
    const held = new WeakMap(), later = !!globalThis.paced?.on
    wrap(GPUCanvasContext, 'configure', function (old, c) { held.set(this, { c }); return old.call(this, later ? c : { ...c, usage: (c.usage ?? 16) | 1 }) })
    // In software a frame shown on a canvas loses the device: the canvas is then a texture of its own, shown nowhere.
    if (set.canvas) wrap(GPUCanvasContext, 'getCurrentTexture', function () { const h = held.get(this), { width, height } = this.canvas; if (h.t?.width !== width || h.t.height !== height) h.t = h.c.device.createTexture({ label: 'canvas', size: [width, height], format: h.c.format, viewFormats: h.c.viewFormats ?? [], usage: 0x17 }); return h.t })
  }

  // ---- a take
  const res = x => { const a = about.get(x); if (a?.kind === 'view') return { thing: a.of, view: a.d }; if (a?.kind || !x?.buffer) return { thing: x }; return { thing: x.buffer, offset: x.offset ?? 0, size: x.size } }
  const thing = (T, x) => { const a = about.get(x); if (!a) return null; if (!T.things.has(a.id)) T.things.set(a.id, { ...a }); return a.id }
  const like = (list, name) => list === true || (list || []).some(w => new RegExp(w, 'i').test(name))
  /** Copies one thing whole, all mips and layers, into a buffer of its own. why: 'before' or 'after' a step. */
  function copy(T, enc, x, step, why, part) {
    const a = about.get(x); if (!a) return
    const out = { thing: thing(T, x), step: step.i, why }, no = say => { T.copies.push({ ...out, missing: say }) }
    if (T.copies.some(c => c.thing === out.thing && c.step === out.step && c.why === why && !c.part)) return
    if (!a.copy) return no(`cannot be copied (${a.format ?? 'mapped buffer'}${a.samples > 1 ? ', several samples' : ''})`)
    const parts = []; let bytes = 0
    if (a.kind === 'buffer') { const at = part ? part.offset - part.offset % 4 : 0, size = part ? Math.ceil(part.size / 4) * 4 : a.size - a.size % 4; parts.push({ at, size }); bytes = size; if (part) out.part = true }
    else for (let mip = 0; mip < a.mips; mip++) {
      const w = Math.max(1, a.size[0] >> mip), h = Math.max(1, a.size[1] >> mip), d = a.dimension === '3d' ? Math.max(1, a.size[2] >> mip) : a.size[2]
      const row = Math.ceil(w * TEXEL[a.format] / 256) * 256; parts.push({ mip, w, h, d, row, from: bytes, size: row * h * d }); bytes += row * h * d
    }
    if (T.bytes + bytes > T.o.most * 1048576) return no(`over the limit of ${T.o.most} MB: ${(bytes / 1048576).toFixed(1)} MB more`)
    if (bytes > T.device.limits.maxBufferSize) return no('larger than a buffer may be')
    T.bytes += bytes; const was = T.own; T.own = true
    const to = T.device.createBuffer({ label: 'look: copy', size: bytes, usage: 9 })
    if (a.kind === 'buffer') enc.copyBufferToBuffer(x, parts[0].at, to, 0, parts[0].size)
    else for (const p of parts) enc.copyTextureToBuffer({ texture: x, mipLevel: p.mip }, { buffer: to, offset: p.from, bytesPerRow: p.row, rowsPerImage: p.h }, [p.w, p.h, p.d])
    T.own = was; T.copies.push({ ...out, parts, bytes, to })
  }

  /** Everything a step binds: [{ group, binding, name, type, how, thing, ... }]. */
  function bound(T, p, groups) {
    const out = [], known = new Map(touched(p).map(b => [`${b.group}:${b.binding}`, b]))
    for (const [g, [bg, offsets]] of [...groups].sort((a, b) => a[0] - b[0])) {
      const a = about.get(bg); if (!a) continue
      const layout = about.get(a.layout)?.entries, moved = layout?.filter(e => e.buffer?.hasDynamicOffset).map(e => e.binding).sort((x, y) => x - y) ?? []
      for (const e of a.entries) {
        const k = known.get(`${g}:${e.binding}`), r = res(e.resource), s = about.get(e.resource), b = { group: g, binding: e.binding, name: k?.name, type: k?.type, how: k?.how ?? 'not used' }
        if (s?.kind === 'sampler') { out.push({ ...b, sampler: s.d }); continue }
        const of = about.get(r.thing); Object.assign(b, { thing: thing(T, r.thing), x: r.thing, view: r.view })
        if (of?.kind === 'buffer') { b.offset = (r.offset ?? 0) + (moved.includes(e.binding) ? offsets?.[moved.indexOf(e.binding)] ?? 0 : 0); b.size = r.size ?? of.size - b.offset }
        out.push(b)
      }
    }
    return out
  }
  const open = (T, name, kind) => { const s = { i: T.steps.length, tick: T.tick, name, kind, binds: [], targets: [] }; T.steps.push(s); return s }
  const alive = kind => lists[kind].map(r => r.deref()).filter(Boolean)
  function named(T, enc, w, s, why) {
    const what = new RegExp(w.what, 'i'), seen = new Set()
    for (const b of [...s.binds, ...s.targets]) if (b.x && b.how !== 'not used' && (what.test(about.get(b.x)?.label) || what.test(b.name ?? ''))) seen.add(b.x)
    // Not of this step: anything alive of that label, but only where the step is named, and once.
    if (!seen.size && w.step && !w.done) for (const x of [...alive('texture'), ...alive('buffer')]) { const l = about.get(x).label; if (what.test(l) && !l.startsWith('look:')) seen.add(x) }
    for (const x of seen) copy(T, enc, x, s, why); if (seen.size) w.done = true
  }
  const dumps = (T, s, before) => (T.o.dump ?? []).filter(w => !!w.before === before && (!w.step || new RegExp(w.step, 'i').test(s.name)))
  function before(T, enc, s) {
    const pack = s.pack = s.kind !== 'copy' && s.kind !== 'march' && like(T.o.pack, s.name) && (T.packed = (T.packed ?? 0) + 1) <= (T.o.packs ?? 1)
    const all = [...s.binds, ...(s.vertex ?? []).filter(Boolean).map(v => ({ ...v, how: 'read' })), ...s.index ? [{ ...s.index, how: 'read' }] : [], ...s.indirect ? [{ ...s.indirect, how: 'read' }] : [], ...(s.draws ?? []).flatMap(d => d.args.filter(x => x?.x).map(x => ({ ...x, how: 'read' })))]
    for (const b of all) {
      if (!b.x || b.how === 'not used') continue
      // What is written in part keeps the rest: a pack needs that too.
      if (pack ? true : like(T.o.check, s.name) && !T.known.has(b.thing) && b.how !== 'write') copy(T, enc, b.x, s, 'before', !pack && b.how === 'uniform' ? b : undefined)
      if (b.how !== 'uniform' && like(T.o.check, s.name)) T.known.add(b.thing)
    }
    if (pack) for (const t of s.targets) if (t.load === 'load') copy(T, enc, t.x, s, 'before')
    for (const w of dumps(T, s, true)) named(T, enc, w, s, 'before')
  }
  function after(T, enc, s) {
    for (const b of [...s.binds.filter(b => /write/.test(b.how)), ...s.targets.filter(t => !t.readOnly)]) if (b.x) { if (like(T.o.check, s.name) || s.pack || like(T.o.after, s.name)) { T.known.add(b.thing); copy(T, enc, b.x, s, 'after') } else T.known.delete(b.thing) }
    for (const w of dumps(T, s, false)) named(T, enc, w, s, 'after')
  }
  function clock(T, d, s) {
    if (d?.timestampWrites || !T.stamps || T.stamps.n >= T.stamps.most) return d
    const k = T.stamps.n++; s.stamp = k; return { ...d, timestampWrites: { querySet: T.stamps.set, beginningOfPassWriteIndex: 2 * k, endOfPassWriteIndex: 2 * k + 1 } }
  }

  // A march that paced.js cuts is drawn after it is recorded: what it binds is learnt from the last time it was drawn.
  const learnt = new WeakMap()
  function learning(key, pass) {
    const l = learnt.get(key) ?? { seen: new Map() }; learnt.set(key, l); let p = null; const groups = new Map(), f = Object.create(pass)
    f.setPipeline = x => { p = x; pass.setPipeline(x) }; f.setBindGroup = (i, g, ...o) => { groups.set(i, [g, o[0]]); pass.setBindGroup(i, g, ...o) }
    for (const n of ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']) f[n] = (...a) => { l.seen.set(nameOf(p), { p, groups: new Map(groups), a }); pass[n](...a) }
    f.end = () => pass.end(); return f
  }
  /** Stands in for a compute pass: a real one for each dispatch, with the state it had. */
  function compute(T, enc, real, d) {
    let p = null, n = 0, own = d?.timestampWrites; const groups = new Map(), label = d?.label || 'compute'
    const go = (s, f) => { n++; before(T, enc, s); const r = real(clock(T, { ...d, timestampWrites: own }, s)); own = undefined; if (p) { r.setPipeline(p); for (const [i, [g, o]] of groups) if (o) r.setBindGroup(i, g, o); else r.setBindGroup(i, g) } f(r); r.end(); after(T, enc, s) }
    const step = () => { const s = open(T, `${label} > ${nameOf(p)}${n ? ` #${n}` : ''}`, 'compute'); s.pipes = [nameOf(p)]; s.pipeline = p; s.binds = bound(T, p, groups); return s }
    return { label: d?.label ?? '', setPipeline(x) { p = x }, setBindGroup(i, g, o, a, c) { if (g) groups.set(i, [g, o && (a === undefined ? [...o] : [...o].slice(a, a + c))]); else groups.delete(i) },
      dispatchWorkgroups(x, y = 1, z = 1) { const s = step(); s.groups = [x, y, z]; go(s, r => r.dispatchWorkgroups(x, y, z)) },
      dispatchWorkgroupsIndirect(b, at) { const s = step(); s.indirect = { thing: thing(T, b), x: b, at }; go(s, r => r.dispatchWorkgroupsIndirect(b, at)) },
      march(key, weight, from, rows, draw) {
        const s = open(T, `${label} > march`, 'march'); s.rows = [from, rows]
        for (const [name, { p: q, groups: g, a }] of learnt.get(key)?.seen ?? []) { (s.pipes ??= []).push(name); (s.work ??= []).push(a.filter(x => typeof x === 'number')); s.binds.push(...bound(T, q, g)) }
        if (s.pipes) s.name += ` ${s.pipes.join(' + ')}`; else s.said = 'never drawn before this take: what it binds is not known'
        const q = p; p = null; go(s, r => paced.__march(r, key, weight, from, rows, draw)); p = q
      },
      pushDebugGroup() { }, popDebugGroup() { }, insertDebugMarker() { }, end() { if (!n && own) real({ ...d }).end() } }
  }
  const spread = c => c === undefined ? undefined : c[Symbol.iterator] ? [...c] : [c.r, c.g, c.b, c.a]
  /** Stands in for a render pass: kept as a list and drawn at its end, for its inputs to be copied before it begins. */
  function render(T, enc, real, d) {
    const s = open(T, d.label || 'render', 'render'), groups = new Map(), list = [], state = { vertex: [], index: undefined }; let p = null; s.draws = []; s.pipes = []
    const target = (v, o) => { if (!v) return; const r = res(v); s.targets.push({ x: r.thing, thing: thing(T, r.thing), view: r.view, how: 'write', ...o }) }
    for (const c of d.colorAttachments ?? []) if (c) { target(c.view, { load: c.loadOp, store: c.storeOp, clear: spread(c.clearValue) }); target(c.resolveTarget, { load: 'clear', store: 'store', resolve: true }) }
    const z = d.depthStencilAttachment; if (z) target(z.view, { depth: true, load: z.depthLoadOp ?? 'load', store: z.depthStoreOp, clear: [z.depthClearValue ?? 0], readOnly: z.depthReadOnly })
    const see = (name, a) => {
      if (name === 'setPipeline') p = a[0]
      else if (name === 'setBindGroup') groups.set(a[0], [a[1], a[2] && [...a[2]]])
      else if (name === 'setVertexBuffer') state.vertex[a[0]] = a[1] ? { x: a[1], thing: thing(T, a[1]), at: a[2] ?? 0 } : null
      else if (name === 'setIndexBuffer') state.index = { x: a[0], thing: thing(T, a[0]), format: a[1], at: a[2] ?? 0 }
      else if (name === 'setViewport') s.viewport = a
      else if (name === 'setScissorRect') s.scissor = a
      else if (name === 'executeBundles') { for (const b of a[0]) for (const o of about.get(b)?.ops ?? []) see(...o); p = null; groups.clear(); state.vertex = []; state.index = undefined }
      else if (/^draw/.test(name)) {
        const binds = bound(T, p, groups), n = nameOf(p); if (!s.pipes.includes(n)) s.pipes.push(n)
        for (const b of binds) if (!s.binds.some(o => o.thing === b.thing && o.group === b.group && o.binding === b.binding && o.offset === b.offset)) s.binds.push(b)
        s.draws.push({ pipe: n, pipeline: p, binds, name, args: a.map(x => typeof x === 'object' ? { thing: thing(T, x), x } : x), vertex: [...state.vertex], index: state.index })
      }
    }
    const pass = { label: d.label ?? '' }
    for (const n of Object.getOwnPropertyNames(GPURenderPassEncoder.prototype)) if (!['constructor', 'label', 'end'].includes(n)) pass[n] = (...a) => { a = a.map(x => ArrayBuffer.isView(x) ? x.slice() : x); list.push([n, a]); see(n, a) }
    pass.end = () => {
      s.name += ` > ${s.pipes.join(' + ') || 'only cleared'}`; s.vertex = s.draws.flatMap(x => x.vertex); s.index = s.draws.find(x => x.index)?.index
      before(T, enc, s); const r = real(clock(T, d, s)); for (const [n, a] of list) r[n](...a); r.end(); after(T, enc, s)
    }
    return pass
  }
  wrap(GPUDevice, 'createRenderBundleEncoder', function (old, d) {
    const e = old.call(this, d), ops = [], finish = e.finish.bind(e)
    for (const n of Object.getOwnPropertyNames(GPURenderBundleEncoder.prototype)) if (!['constructor', 'label', 'finish'].includes(n)) { const f = e[n].bind(e); e[n] = (...a) => { ops.push([n, a]); return f(...a) } }
    e.finish = x => note(finish(x), { ops }); return e
  })
  const COPIES = { copyBufferToBuffer: a => typeof a[1] === 'object' ? [a[0], a[1]] : [a[0], a[2]], copyBufferToTexture: a => [a[0].buffer, a[1].texture], copyTextureToBuffer: a => [a[0].texture, a[1].buffer], copyTextureToTexture: a => [a[0].texture, a[1].texture], clearBuffer: a => [null, a[0]] }
  wrap(GPUDevice, 'createCommandEncoder', function (old, d) {
    const enc = old.call(this, d), now = () => { const T = taking; if (!T || T.own) return null; if (!T.device) { T.device = this; stamps(T) } return T.device === this ? T : null }
    for (const [n, f] of [['beginComputePass', compute], ['beginRenderPass', render]]) { const was = enc[n].bind(enc); enc[n] = x => { const T = now(); return T ? f(T, enc, was, x) : was(x) } }
    for (const [n, ends] of Object.entries(COPIES)) {
      const was = enc[n].bind(enc)
      enc[n] = (...a) => {
        const T = now(); if (!T) return was(...a)
        const s = open(T, n, 'copy'), [from, to] = ends(a); for (const [x, how] of [[from, 'read'], [to, 'write']]) if (x && about.has(x)) s.binds.push({ x, thing: thing(T, x), how })
        // A copy into a buffer that is read back is the engine's own reading, not drawing.
        const reading = to && about.get(to)?.usage & 1; if (!reading) before(T, enc, s); was(...a); if (!reading) after(T, enc, s)
      }
    }
    return enc
  })
  for (const n of ['writeBuffer', 'writeTexture']) wrap(GPUQueue, n, function (old, to, ...a) {
    const T = taking, x = to?.texture ?? to
    if (T && !T.own && about.has(x)) {
      const id = thing(T, x), was = T.steps.at(-1), data = n === 'writeBuffer' ? a[1] : a[0], bytes = n === 'writeBuffer' && a[3] !== undefined ? a[3] * (data.BYTES_PER_ELEMENT ?? 1) : data.byteLength
      if (was?.kind === 'upload' && was.binds[0].thing === id) { was.bytes += bytes; was.times++ } else { const s = open(T, n, 'upload'); s.bytes = bytes; s.times = 1; s.binds.push({ x, thing: id, how: 'write' }) }
    }
    return old.call(this, to, ...a)
  })
  wrap(GPUQueue, 'submit', function (old, l) { if (taking && !taking.own) taking.submits.push(taking.steps.length); return old.call(this, l) })
  if (globalThis.paced?.march) { paced.__march = paced.march; paced.march = (pass, key, weight, from, rows, draw) => { const f = (q, y, n) => draw(learning(key, q), y, n); return pass.march ? pass.march(key, weight, from, rows, f) : paced.__march(pass, key, weight, from, rows, f) } }

  function stamps(T) {
    T.stamps = null; if (T.o.times === false || globalThis.paced?.on || !T.device.features.has('timestamp-query')) return
    const most = 1024; T.stamps = { most, n: 0, set: T.device.createQuerySet({ type: 'timestamp', count: 2 * most }) }
  }
  async function stamped(T) {
    if (!T.stamps?.n) return
    const size = 16 * T.stamps.n, a = T.device.createBuffer({ size, usage: 0x204 }), b = T.device.createBuffer({ size, usage: 9 }), e = T.device.createCommandEncoder()
    e.resolveQuerySet(T.stamps.set, 0, 2 * T.stamps.n, a, 0); e.copyBufferToBuffer(a, 0, b, 0, size); T.device.queue.submit([e.finish()]); await b.mapAsync(1)
    const t = new BigUint64Array(b.getMappedRange()); for (const s of T.steps) if (s.stamp !== undefined && t[2 * s.stamp] > 0n && t[2 * s.stamp + 1] >= t[2 * s.stamp]) s.ms = Number(t[2 * s.stamp + 1] - t[2 * s.stamp]) / 1e6
    b.destroy()
  }
  /** What is needed to make a pipeline again. */
  function recipe(T, p) {
    const d = about.get(p).d, stage = k => d[k] ? { module: (T.modules.set(about.get(d[k].module).id, about.get(d[k].module)), about.get(d[k].module).id), entry: entryOf(d[k], k), constants: d[k].constants, buffers: d[k].buffers && [...d[k].buffers], targets: d[k].targets && [...d[k].targets] } : undefined
    return { name: nameOf(p), layouts: d.layout === 'auto' ? 'auto' : about.get(d.layout).groups.map(g => about.get(g)?.entries ?? []), compute: stage('compute'), vertex: stage('vertex'), fragment: stage('fragment'), primitive: d.primitive, depthStencil: d.depthStencil, multisample: d.multisample }
  }

  globalThis.look = {
    /**
     * Records all that is sent while `run` runs, and hands it to the reader (inside.mjs): frame.json, the shader texts, the copies.
     * o, every name a pattern: { check: every output, and every input at its first reading (true, or only of the steps named: long fills take the room of all else); dump: [{ what: label or variable, step?, before? }]; after: [steps whose
     *   outputs are copied]; pack: [steps with all inputs and outputs], packs: at most so many (1); most: MB of copies (512); times: false for none }.
     */
    async take(o, run) {
      if (taking) throw Error('look: a take is running')
      const T = taking = { o: { most: 512, ...o }, steps: [], things: new Map(), modules: new Map(), copies: [], known: new Set(), submits: [], bytes: 0, tick: 0, device: null, own: false }
      let on = true; const tick = () => { if (on) { T.tick++; requestAnimationFrame(tick) } }; requestAnimationFrame(tick)
      try { await run() } finally { on = false; taking = null }
      if (!T.device) throw Error('look: nothing was drawn during the take')
      await stamped(T); let n = 0
      for (const c of T.copies) if (!c.missing) { await c.to.mapAsync(1); c.file = `data/${String(n++).padStart(4, '0')}.bin`; await send(c.file, c.to.getMappedRange()); c.to.unmap(); c.to.destroy(); delete c.to }
      const packs = T.steps.filter(s => s.pack).map(s => ({ step: s.i, pipe: s.pipeline && recipe(T, s.pipeline), draws: s.draws?.map(d => recipe(T, d.pipeline)) }))
      for (const s of T.steps) for (const p of [s.pipeline, ...(s.draws ?? []).map(d => d.pipeline)]) if (p) { const r = recipe(T, p); s.texts = [...new Set([...s.texts ?? [], ...['compute', 'vertex', 'fragment'].map(k => r[k]?.module).filter(Boolean)])] }
      for (const m of T.modules.values()) await send(`wgsl/${m.id}.wgsl`, m.code)
      const c = document.querySelector('canvas'), hide = new Set(['x', 'pipeline'])
      await send('frame.json', JSON.stringify({ version: 1, page: { canvas: c && [c.width, c.height], css: [innerWidth, innerHeight], ratio: devicePixelRatio }, paced: !!globalThis.paced?.on, submits: T.submits, steps: T.steps, things: [...T.things.values()], modules: [...T.modules.values()].map(({ id, label }) => ({ id, label })), copies: T.copies, packs, costs: globalThis.paced?.costs?.().map(([a, b]) => [a, b]) }, (k, v) => hide.has(k) ? undefined : v))
      return { steps: T.steps.length, copies: n, missing: T.copies.filter(c => c.missing).length, MB: +(T.bytes / 1048576).toFixed(1), packs: packs.length }
    },
    /** Labels of all that is alive, with sizes: to find a name. */
    alive: () => ['texture', 'buffer'].flatMap(k => alive(k).map(x => { const { label, size, format } = about.get(x); return { kind: k, label, size, format } })),
  }
  async function send(name, data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data), most = 16 << 20
    for (let at = 0; at === 0 || at < bytes.length; at += most) { const r = await fetch(`/__look?file=${encodeURIComponent(name)}&at=${at}`, { method: 'POST', body: bytes.slice(at, at + most) }); if (!r.ok) throw Error(`look: ${name} was not written`) }
  }
})()
