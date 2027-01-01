// Page side of a capture that shares the graphics chip with other work (guard.mjs puts it in a page before its scripts run).
//
// No submission may hold the chip for long. What the page records is kept here, cut between its dispatches, and sent in
// small submissions, each finished before the next. Work never seen before goes alone; only what has a time of its own is
// put together, and then it is counted at the dearest that work has ever been.
// A march is cut when it is sent, not when it is recorded: `paced.march` is told how to draw some rows of it. Rows never
// timed go two at a time, one kernel a submission.
// The first lost device ends the job for good, and so does a piece over the limit that cannot be made smaller.
// The chip's own begin and end of each piece are written beside its time where the browser has timestamp-query. Between them may
// lie what others drew, so the piece's own time is at most what they span. A piece over the limit on the wall is judged by them (see run below).
//
// GPU_PACED = { pace: true, limit: 100 ms a submission, stop: 400 ms ends the job, stall: 15000 ms on the wall ends it too, job: its name, log: true tells gpuPiece(what, ms, pipelines compiled meanwhile) of each piece } before this script, all optional.
(() => {
  const set = Object.assign({ pace: true, limit: 100, stop: 400, stall: 15000, least: 2, most: 128, job: '',
    // Pipelines that march a picture, as module label / entry point: only paced.march may draw with them.
    // `allow`: names of those that may go uncut in this job, exactly. Each goes alone, and its times are kept apart ('uncut ...').
    marches: '^dust march(, \\d+ layers)?/(main|ks_(light|dense1|denseN|prim))$|^closure march/cl_\\w+$', allow: [] }, globalThis.GPU_PACED)
  const MARCH = new RegExp(set.marches)
  const GOAL = set.limit * 0.1 // of what is put together: it may become ten times dearer from one frame to the next and still keep to the limit
  const stats = { sent: 0, units: 0, longest: 0, over: 0, again: 0, stalls: 0, marches: 0 }
  let dead = '', flying = '', last = null // last: the clock record of the piece in `flying`
  const real = {}, wrap = (C, name, f) => { const old = C.prototype[name]; real[C.name + '.' + name] = old; C.prototype[name] = function (...a) { return f.call(this, old, ...a) } }
  const call = (C, name, on, ...a) => real[C.name + '.' + name].apply(on, a)

  let stopped; const halted = new Promise((_, no) => { stopped = no }); halted.catch(() => { })
  /** kind: 'lost' (the device), 'limit' (a piece too long), 'fault' (this script or the page). */
  function stop(why, kind = 'fault') {
    if (dead) return
    dead = `${set.job ? set.job + ': ' : ''}${why}`; queue.length = 0; stopped(Error('GPU stopped: ' + dead))
    const told = JSON.stringify({ kind, why: String(why), pass: flying || (set.pace ? 'none in flight' : 'not known: not paced'), chip: last?.says })
    console.error('GPU STOP ' + told); globalThis.gpuStop?.(told)
  }
  const alive = () => { if (dead) throw Error('GPU stopped: ' + dead) }

  // ---------------------------------------------------------------- losses, paced or not
  wrap(GPU, 'requestAdapter', function (old, ...a) { return dead ? Promise.resolve(null) : old.apply(this, a) })
  wrap(GPUAdapter, 'requestDevice', async function (old, ...a) {
    alive(); const d = await old.apply(this, a)
    d.lost.then(i => { console.error(`GPU LOST ${new Date().toISOString()} ${set.job} reason: ${i.reason} message: ${i.message}`); if (i.reason !== 'destroyed') stop(`device lost (${i.reason}): ${i.message}`, 'lost') })
    d.addEventListener?.('uncapturederror', e => { if (/hang|lost|IOGPU|Impacting/i.test(e.error.message)) stop(e.error.message, 'lost'); else if (/out of memory/i.test(e.error.message)) stop(e.error.message) })
    return d
  })
  const made = new WeakMap() // module -> its label; pipeline -> label / entry point
  wrap(GPUDevice, 'createShaderModule', function (old, d) { const m = old.call(this, d); made.set(m, d.label ?? ''); return m })
  // Compiling can hold up what is in flight. A pipeline made at once gives no sign of its end: it counts as unfinished until an empty submission sent later is back.
  const compiles = new Map(); let compiled = 0, during = null
  const compiling = (d, background = false) => { const id = ++compiled, name = `${made.get(d?.compute?.module ?? d?.vertex?.module) || 'unnamed'}/${d?.compute?.entryPoint ?? d?.vertex?.entryPoint ?? ''}`; compiles.set(id, { name, background }); during?.add(name); return () => over(id) }
  // For what is said of a stop only: programs whose compiling ended within the last second.
  let ended = []
  const over = id => { const c = compiles.get(id); if (compiles.delete(id)) ended = [...ended.filter(x => x.at > performance.now() - 2000), { name: c.name, at: performance.now() }] }
  const compilesSay = (beside, from) => { const late = ended.filter(x => x.at <= from && from - x.at <= 1000).map(x => `${x.name} ${(from - x.at).toFixed(0)} ms before`)
    return `; being compiled: ${beside.size ? [...beside].join(', ') : 'nothing'}; compiled within the second before: ${late.length ? late.join(', ') : 'nothing'}` }
  const madeOf = d => `${made.get(d.compute.module) ?? ''}/${d.compute.entryPoint ?? ''}`
  wrap(GPUDevice, 'createComputePipeline', function (old, d) { compiling(d); const p = old.call(this, d); made.set(p, madeOf(d)); return p })
  wrap(GPUDevice, 'createRenderPipeline', function (old, d) { compiling(d); const p = old.call(this, d); made.set(p, `${made.get(d?.vertex?.module) ?? ''}/${d?.fragment?.entryPoint ?? ''}`); return p })
  wrap(GPUDevice, 'createComputePipelineAsync', async function (old, d) { const over = compiling(d, true); try { const p = await old.call(this, d); made.set(p, madeOf(d)); return p } finally { over() } })
  const queue = []
  // Buffers of a megabyte and more: made and not yet used, and what was made or written since the last submission, which bears its cost. For what is said of a long piece only.
  const MB = 2 ** 20, unused = new WeakSet(); let heard = []
  wrap(GPUDevice, 'createBuffer', function (old, d) { const b = old.call(this, d); if (d.size >= MB) { unused.add(b); heard.push(`made ${sized(b, d)}`) } return b })
  const sized = (b, d = b) => `${d.label || 'unnamed'} of ${(d.size / MB).toFixed(1)} MB`
  const using = b => { const first = unused.delete(b); return `${sized(b)}${first ? ', its first use' : ''}` }
  const large = b => b?.size >= MB
  const dearest = new Map(), marched = new Map()
  let anew = () => { }
  globalThis.paced = {
    on: set.pace, stats, stop, get dead() { return dead },
    /**
     * What each piece of work cost at most since the last reset, for judge() in guard.mjs: [name, ms], and for each kernel of a march also
     * { at: the rows of that piece, small: ms of the dearest of its smallest pieces, smallAt }. small is there only if one was timed.
     * chip, and smallChip for small: { wall, says, and if it was stamped begin, end, ms }: the whole time on the wall and the chip's own clock, in ms.
     */
    costs: (reset = false) => { const out = [...dearest].map(([name, { ms, chip }]) => [name, ms, { chip }]).concat([...marched.values()].flatMap(k => [...k.values()]).map(({ name, ms, ...how }) => [name, ms, how])).sort((a, b) => b[1] - a[1]); if (reset) { dearest.clear(); marched.clear(); anew() } return out },
  }
  if (!set.pace) return

  // ---------------------------------------------------------------- what the page records
  let cutting = false // a march is being drawn in pieces
  const plain = x => x === undefined ? x : ArrayBuffer.isView(x) ? x.slice() : Array.isArray(x) ? x.slice() : x
  // A page may change a description between two passes: the browser reads it at the call, so what waits here is a copy.
  const kept = x => Array.isArray(x) ? x.map(kept) : x && typeof x === 'object' && Object.getPrototypeOf(x)?.constructor?.name === 'Object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, kept(v)])) : plain(x)
  const ids = new WeakMap(); let lastId = 0
  const idOf = x => { if (!ids.has(x)) ids.set(x, ++lastId); return ids.get(x) }
  class Pass {
    constructor(list, kind, desc) { this.list = list; this.kind = kind; this.desc = kept(desc); this.ops = []; this.pipe = null; this.groups = new Map(); this.units = []; this.label = desc?.label ?? '' }
    get compute() { return this.kind === 'compute' }
    setPipeline(p) { this.pipe = p; this.ops.push(['setPipeline', [p]]) }
    setBindGroup(i, ...a) { a = a.map(plain); this.groups.set(i, a); this.ops.push(['setBindGroup', [i, ...a]]) }
    dispatch(name, a) { this.units.push({ pipe: this.pipe, groups: [...this.groups], name, a }) }
    dispatchWorkgroups(...a) { this.dispatch('dispatchWorkgroups', a) }
    dispatchWorkgroupsIndirect(...a) { this.dispatch('dispatchWorkgroupsIndirect', a) }
    pushDebugGroup() { } popDebugGroup() { } insertDebugMarker() { }
    end() {
      if (!this.compute) { this.list.push({ kind: 'render', desc: this.desc, ops: this.ops, key: 'render ' + ([...new Set(this.ops.flatMap(([n, [x]]) => n === 'setPipeline' ? [x] : n === 'executeBundles' ? [...x] : []))].map(p => `${made.get(p) ?? p.label ?? ''}#${idOf(p)}`).join(' + ') || 'nothing') }); return }
      if (!this.units.length) this.units.push({ pipe: null, groups: [] })
      for (const u of this.units) if (!u.march && set.allow.includes(made.get(u.pipe))) u.uncut = `uncut ${made.get(u.pipe)}`
      const loose = !cutting && this.units.find(u => !u.march && !u.uncut && MARCH.test(made.get(u.pipe) ?? ''))
      if (loose) { stop(`a march was not handed over through paced.march, and would go whole: ${made.get(loose.pipe)}`); alive() }
      this.units.forEach((u, i) => this.list.push({ kind: 'compute', pass: this, first: i === 0, last: i === this.units.length - 1, key: u.pipe, ...u }))
    }
  }
  /**
   * In place of the dispatches of a march over rows [from, from + rows) in `pass`: draw(pass, y, n) draws n of them from y on, and is
   * called later, in any order. `key`: an object that stands for this march; weight: how much finer its steps are. Each has times of its own.
   */
  globalThis.paced.march = (pass, key, weight, from, rows, draw) => { stats.marches++; pass.units.push({ march: { key, weight, from, rows, draw } }) }
  for (const n of Object.getOwnPropertyNames(GPURenderPassEncoder.prototype)) if (!(n in Pass.prototype) && n !== 'label')
    Pass.prototype[n] = function (...a) { this.ops.push([n, a.map(plain)]) }
  class Encoder {
    constructor(dev, desc) { this.dev = dev; this.label = desc?.label ?? ''; this.list = [] }
    beginComputePass(d) { return new Pass(this.list, 'compute', d) }
    beginRenderPass(d) { return new Pass(this.list, 'render', d) }
    pushDebugGroup() { } popDebugGroup() { } insertDebugMarker() { }
    finish() { return { units: this.list, label: this.label } }
  }
  for (const n of ['copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'copyTextureToTexture', 'clearBuffer', 'resolveQuerySet', 'writeTimestamp'])
    Encoder.prototype[n] = function (...a) { this.list.push({ kind: 'copy', name: n, a, key: n }) }
  wrap(GPUDevice, 'createCommandEncoder', function (_, d) { alive(); return new Encoder(this, d) })

  // ---------------------------------------------------------------- the queue: in order, each finished before the next
  let running = null, waiting = []
  const add = job => { alive(); queue.push(job); running ??= pump() }
  const later = f => new Promise((yes, no) => { add({ f: async () => { try { yes(await f()) } catch (e) { no(e) } } }); halted.catch(no) })
  const idle = () => queue.length || running ? new Promise(r => waiting.push(r)) : Promise.resolve()

  // What the shortest work takes here now, waiting for others' turns included. It is not the page's own cost.
  const pings = []; let since = 99, wait = 0; const small = new WeakMap()
  /** now: at once, not only every tenth time; keep: its time counts for what is usual. */
  async function ping(q, dev, now = false, keep = true) {
    if (!now && ++since < 10) return wait; since = 0
    let b = small.get(dev); if (!b) { b = dev.createBuffer({ size: 16, usage: 8 }); small.set(dev, b) }
    const n = compiled, beside = compiles.size, e = call(GPUDevice, 'createCommandEncoder', dev); e.clearBuffer(b); const t0 = performance.now()
    call(GPUQueue, 'submit', q, [e.finish()]); await Promise.race([call(GPUQueue, 'onSubmittedWorkDone', q), halted])
    const ms = performance.now() - t0
    if (ms > 1000) console.error(`GPU PING ${new Date().toISOString()} ${set.job}: an empty submission took ${ms.toFixed(0)} ms, after '${flying || 'nothing'}'${compiles.size ? `; being compiled: ${[...compiles.values()].map(c => c.name).join(', ')}` : ''}`)
    if (!keep || beside || compiled !== n) return wait // a compile's time is not what is usual, and would hide the work's own
    pings.push(ms); if (pings.length > 9) pings.shift(); wait = [...pings].sort((a, b) => a - b)[pings.length >> 1]
    return ms
  }
  // ---- the chip's own clock. Stamps are read back between pieces, in a submission of their own that no time counts: at once after a dear piece,
  // else when there are many or the queue is empty and somebody waits for that.
  const clocks = new Map(), PIECES = 32; let toldClock = false, origin
  const soon = (p, ms = 1000) => { let id; return Promise.race([p, new Promise(r => { id = globalThis.setTimeout?.(r, ms, Infinity) })]).finally(() => globalThis.clearTimeout?.(id)) }
  const noClock = why => { if (!toldClock) { toldClock = true; console.error(`GPU CLOCK ${set.job}: ${why}; pieces have only their time on the wall`) } }
  function clockOf(dev) {
    let c = clocks.get(dev); if (c) return c; clocks.set(dev, c = { list: [], off: '', end: 0n })
    if (!dev.features?.has('timestamp-query')) { c.off = 'no timestamp-query here'; noClock(c.off); return c }
    try {
      c.set = dev.createQuerySet({ type: 'timestamp', count: 2 * PIECES }); c.from = dev.createBuffer({ size: 16 * PIECES, usage: 0x200 | 4 }); c.to = dev.createBuffer({ size: 16 * PIECES, usage: 8 | 1 }); c.page = dev.createBuffer({ size: 512 * PIECES, usage: 0x200 | 4 })
    } catch (e) { c.off = 'no clock: ' + e.message; noClock(c.off) }
    return c
  }
  /**
   * Where the stamps of a piece go, or why it has none: they lie on its first and last pass. A copy has no clock. A pass has room for one: where the page's own
   * runs from the begin to the end of the piece, that is read. (A small pass before and after would not do: nothing ties it to the work, and the chip runs it out of order.)
   */
  const theirs = u => (u.pass?.desc ?? u.desc)?.timestampWrites
  /** What may go together: a copy goes alone (only so can it be sent again), one pass with a clock of the page (which is read), and all else (which is stamped). */
  const sort = u => u.kind === 'copy' ? u : theirs(u) ? u.pass ?? u : ''
  function stamps(dev, units, rec) {
    const c = clockOf(dev), a = units[0], b = units[units.length - 1], t = theirs(a)
    if (c.off) { rec.says = c.off; return null }
    const whole = t && (a.kind === 'render' ? units.length === 1 : a.pass === b.pass && a.first && b.last) && t.beginningOfPassWriteIndex !== undefined && t.endOfPassWriteIndex !== undefined
    if (!whole && (a.kind === 'copy' || b.kind === 'copy' || t || theirs(b))) { rec.says = 'not stamped: a copy, or part of a pass with a clock of the page'; return null }
    c.list.push(rec); rec.page = whole; return { querySet: c.set, at: 2 * (c.list.length - 1), page: whole && t, to: c.page }
  }
  function stamped(c, rec, begin, end) {
    const before = c.end; if (end) c.end = end
    if (!begin || !end) rec.says = 'stamp missing (zero)'
    // A stamp of an earlier piece left in its place shows as a begin before that one's end; up to a millisecond may be rounding.
    else if (end < begin || begin + 1000000n < before) rec.says = `stamps run backwards: begin ${Number(begin - (origin ?? 0n)) / 1e6}, end ${Number(end - (origin ?? 0n)) / 1e6}, the last one ended ${Number(before - (origin ?? 0n)) / 1e6} ms`
    else {
      origin ??= begin; const ms = x => Number(x) / 1e6
      Object.assign(rec, { begin: ms(begin - origin), end: ms(end - origin), ms: ms(end - begin) })
      rec.says = `chip began ${rec.begin.toFixed(1)}, ended ${rec.end.toFixed(1)}: ${rec.ms.toFixed(1)} ms of ${rec.wall.toFixed(1)} on the wall`
    }
  }
  /** Never throws, and never stops a job. patience: ms until the stamps are given up. */
  async function readClock(q, dev, patience = 1000) {
    const c = clocks.get(dev), list = c?.list; if (!list?.length || dead) return
    c.list = []
    try {
      const e = call(GPUDevice, 'createCommandEncoder', dev), n = list.length; e.resolveQuerySet(c.set, 0, 2 * n, c.from, 0); e.copyBufferToBuffer(c.from, 0, c.to, 0, 16 * n)
      list.forEach((rec, i) => { if (rec.page) for (const k of [0, 1]) e.copyBufferToBuffer(c.page, 512 * i + 256 * k, c.to, 16 * i + 8 * k, 8) })
      call(GPUQueue, 'submit', q, [e.finish()]); await Promise.race([call(GPUQueue, 'onSubmittedWorkDone', q), halted])
      if (await soon(Promise.race([call(GPUBuffer, 'mapAsync', c.to, 1), halted]), patience) === Infinity) throw Error(`no answer in ${patience} ms`)
      const t = new BigUint64Array(c.to.getMappedRange().slice(0)); c.to.unmap()
      list.forEach((rec, i) => stamped(c, rec, t[2 * i], t[2 * i + 1]))
    } catch (e) { if (dead) return; c.off = 'stamps not read: ' + e.message; for (const rec of list) if (rec.begin === undefined) rec.says = c.off; noClock(c.off) }
  }
  const pipeName = p => made.get(p) || p?.label || 'unnamed'
  const costName = u => u.pipe ? pipeName(u.pipe) : typeof u.key === 'string' ? u.key : 'unnamed' // never by its pass, which it may share with a march
  // For what is said of a long piece only: buffers and textures made and destroyed in the last two seconds, and what all of them hold.
  const held = new Map([['buffers', 0], ['textures', 0]]), sizes = new WeakMap(); let moves = []
  const moved = (what, thing, kind, bytes, label) => { held.set(kind, held.get(kind) + (what === 'made' ? bytes : -bytes)); const at = performance.now(); moves = [...moves.length > 256 ? moves.filter(m => at - m.at <= 2000).slice(-256) : moves, { at, bytes, says: `${what} ${label || 'unnamed'} of ${(bytes / MB).toFixed(1)} MB` }]; if (what === 'made') sizes.set(thing, { kind, bytes, label }); else sizes.delete(thing); return thing }
  const texelBytes = f => { const [, parts, bits] = /^(rgba|bgra|rg|r)(\d+)/.exec(f) ?? []; return parts ? parts.length * bits / 8 : 4 }
  const textureBytes = d => { const [w = 1, h = 1, n = 1] = Array.isArray(d.size) ? d.size : [d.size?.width, d.size?.height, d.size?.depthOrArrayLayers]; return Math.round(w * h * n * texelBytes(String(d.format)) * (d.sampleCount ?? 1) * (d.mipLevelCount > 1 ? 4 / 3 : 1)) }
  wrap(GPUDevice, 'createBuffer', function (old, d) { return moved('made', old.call(this, d), 'buffers', d.size, d.label) })
  if (GPUDevice.prototype.createTexture) wrap(GPUDevice, 'createTexture', function (old, d) { return moved('made', old.call(this, d), 'textures', textureBytes(d), d.label) })
  const gone = thing => { const was = sizes.get(thing); if (was) moved('destroyed', thing, was.kind, was.bytes, was.label) }
  const memorySays = to => { const recent = moves.filter(m => to - m.at <= 2000 && m.bytes >= MB / 16).sort((a, b) => b.bytes - a.bytes); return `; made and destroyed in the 2 s before: ${recent.length ? recent.slice(0, 12).map(m => `${m.says} ${(to - m.at).toFixed(0)} ms before`).join(', ') + (recent.length > 12 ? ` and ${recent.length - 12} smaller` : '') : 'nothing of 64 KB or more'}; held in all: ${[...held].map(([k, n]) => `${(n / MB).toFixed(0)} MB of ${k}`).join(', ')}` }
  // source: W3C Long Tasks and Long Animation Frames. The end of a piece is heard on the page's own thread, so a task of the page that runs meanwhile is counted as time of the piece on the wall.
  const tasks = [], watchers = [], keep = list => { for (const e of list) { const s = [...e.scripts ?? []].sort((a, b) => b.duration - a.duration)[0]; tasks.push({ from: e.startTime, ms: e.duration, who: s && `${s.sourceFunctionName || s.invoker || 'unnamed'} in ${String(s.sourceURL).split('/').pop().split('?')[0]}, ${s.duration.toFixed(0)} ms` }) } tasks.splice(0, Math.max(0, tasks.length - 64)) }
  const Watcher = globalThis.PerformanceObserver
  for (const type of ['longtask', 'long-animation-frame']) if (Watcher?.supportedEntryTypes?.includes(type)) { const w = new Watcher(l => keep(l.getEntries())); w.observe({ type }); watchers.push(w) }
  // What is told beside a stop never keeps the stop itself from being made.
  const told = says => { try { return says() } catch (e) { return `; what else was under way could not be told: ${e}` } }
  // For what is said of a stop only: where a render pass drew and how much it was asked to draw.
  const drewSays = units => { const all = units.filter(u => u.kind === 'render'); if (!all.length) return ''
    const ops = all.flatMap(u => u.ops), area = ops.findLast(([n]) => n === 'setScissorRect')?.[1], count = names => ops.filter(([n]) => names.includes(n)), direct = count(['draw', 'drawIndexed'])
    return `; it drew ${direct.length + count(['drawIndirect', 'drawIndexedIndirect']).length} times, ${direct.reduce((s, [, [corners, times = 1]]) => s + corners * times, 0)} corners as far as the page knows them, ${area ? `within ${area[2]}x${area[3]} px from ${area[0]} ${area[1]}` : 'over its whole target'}` }
  const threadSays = (from, to) => {
    if (!watchers.length) return ''
    for (const w of watchers) keep(w.takeRecords())
    const own = tasks.map(t => ({ ...t, over: Math.min(to, t.from + t.ms) - Math.max(from, t.from) })).filter(t => t.over > 0).sort((a, b) => b.over - a.over), who = own.find(t => t.who)?.who
    return own.length ? `; the page's own thread was in one task for ${own[0].over.toFixed(0)} of these ${(to - from).toFixed(0)} ms${who ? ` (${who})` : ''}; the processor's time of it is not known here, it may have waited for a core` : ''
  }
  const copied = u => u.name === 'copyBufferToBuffer' && [u.a[0], u.a[2]].some(large) ? [`from ${using(u.a[0])} to ${using(u.a[2])}, ${(u.a[4] / MB).toFixed(1)} MB copied`] : []
  const nameOf = u => u.pass?.label || u.key?.label || made.get(u.pipe) || (typeof u.key === 'string' ? u.key : 'unnamed')
  /** Waits until what was compiled before is over, so that it is not counted as time on the chip. */
  async function settle(q, dev) { for (let now; (now = [...compiles].filter(([, c]) => !c.background)).length;) { await ping(q, dev, true, false); for (const [id] of now) over(id); alive() } }
  // Log only (set.log): the march's own counters (buffer 'vt stats') after a dear piece, as they grew since they were last read.
  const books = new Map(); if (set.log) wrap(GPUDevice, 'createBuffer', function (old, d) { const b = old.call(this, d); if (d.label === 'vt stats') books.set(this, { b, size: d.size, was: null, to: null }); return b })
  /** Said of the tree as it is written: how many prims of each kind lie in its lists, and how long the longest lists are. */
  const NODE = 20, lists = new Map(); let longest = ''
  function heardWrite(b, at, copy) {
    if (b.label === 'vt prims' && copy.byteLength >= 96) { const u = new Uint32Array(copy), n = {}; for (let i = 3; i < u.length; i += 24) n[u[i] & 255] = (n[u[i] & 255] ?? 0) + 1; globalThis.gpuPiece?.(`prims in lists by kind: ${JSON.stringify(n)}`, 0, 0) }
    if (b.label !== 'vt nodes') return
    const u = new Uint32Array(copy), first = at / 4; for (let i = 0; i < u.length; i++) if ((first + i) % NODE === 8) lists.set((first + i - 8) / NODE, u[i] >>> 20)
  }
  async function counters(q, dev, what) {
    const k = books.get(dev); if (!k) return
    k.to ??= call(GPUDevice, 'createBuffer', dev, { size: k.size, usage: 9 }); const e = call(GPUDevice, 'createCommandEncoder', dev); e.copyBufferToBuffer(k.b, 0, k.to, 0, k.size); call(GPUQueue, 'submit', q, [e.finish()])
    await Promise.race([call(GPUBuffer, 'mapAsync', k.to, 1), halted]); const now = [...new Uint32Array(k.to.getMappedRange())]; k.to.unmap()
    const top = [...lists.values()].sort((x, y) => y - x).slice(0, 12).join(); if (top !== longest) globalThis.gpuPiece?.(`longest lists: ${longest = top}, of ${lists.size} nodes`, 0, 0)
    globalThis.gpuPiece?.(`counters ${what}: ${now.map((x, i) => x - (k.was?.[i] ?? 0)).join()}`, 0, 0); k.was = now
  }
  /**
   * One submission: its own time in ms. Up to a fifth of the limit that is the time on the wall less the waiting for others. Over it the chip's own
   * stamps decide where they can be read and end after they begin; what the wall shows beyond them is a stall, which is said and ends the
   * job only over set.stall. Without stamps the wall decides, but a piece of a march or a single copy (`repeats`: sent twice it writes the same; of two copies the first may read what the second wrote) that shared
   * its time with a compile is sent once more first. Other work is not sent twice: it may add to what it has written.
   * A march may be repeated because every kernel of it only stores: a class a tile, queues counted afresh, pictures written from the last frame's, which is
   * another texture. Only its counters (vtCount) then count twice.
   */
  async function run(q, dev, units, what, repeats = units.length === 1 && units[0].kind === 'copy') {
    await settle(q, dev); await ping(q, dev); await settle(q, dev); alive()
    flying = what ?? [...new Set(units.map(nameOf))].slice(0, 4).join(', ')
    const beside = during = [...compiles.values()].reduce((s, c) => s.add(c.name), new Set()), rec = last = { wall: 0, says: 'stamps not read', beside: [...heard.splice(0), ...units.flatMap(copied)].slice(-6).join('; ') }, clock = stamps(dev, units, rec), t0 = performance.now()
    call(GPUQueue, 'submit', q, [encode(dev, units, clock)])
    const late = globalThis.setTimeout?.(() => stop(`a submission is not back after ${set.stall} ms`, 'limit'), set.stall)
    try { await Promise.race([call(GPUQueue, 'onSubmittedWorkDone', q), halted]) } finally { during = null; globalThis.clearTimeout?.(late) }
    const all = rec.wall = performance.now() - t0, meanwhile = beside.size ? `; ${beside.size} pipelines compiled meanwhile: ${[...beside].join(', ')}` : '', memory = rec.beside && `; memory: ${rec.beside}`
    rec.around = () => told(() => `${threadSays(t0, t0 + all) || (watchers.length ? '; no long task of the page fell on it' : '')}${drewSays(units)}${compilesSay(beside, t0)}${memorySays(t0)}`)
    stats.sent++; stats.units += units.length; stats.longest = Math.max(stats.longest, all)
    alive()
    if (all > set.stall) stop(`a submission took ${all.toFixed(0)} ms, limit ${set.stall}${meanwhile}`, 'limit')
    alive()
    let ms = Math.max(0.05, all - wait)
    if (all > set.limit) {
      await readClock(q, dev, set.stall); alive() // what held up the piece may hold up its stamps too
      if (rec.end > rec.begin) {
        ms = rec.ms
        if (all - ms > set.limit) { stats.stalls++; console.error(`GPU STALL ${new Date().toISOString()} ${set.job}, ${flying}: ${rec.says}${meanwhile}${memory}${told(() => threadSays(t0, t0 + all))}`) }
        if (ms > set.stop) stop(`a submission took ${ms.toFixed(0)} ms on the chip, limit ${set.stop}${meanwhile}`, 'limit')
      } else {
        if (repeats && beside.size) { stats.stalls++; console.error(`GPU STALL ${new Date().toISOString()} ${set.job}, ${flying}: ${all.toFixed(0)} ms on the wall, ${rec.says}, sent once more${meanwhile}${memory}`); return run(q, dev, units, what, false) }
        // The waiting for others is in it. Theirs or ours? An empty submission, asked at once, tells what they take now.
        const usual = wait, now = await soon(ping(q, dev, true))
        if (all > set.stop) stop(`a submission took ${all.toFixed(0)} ms, waiting for others included; an empty one took ${Number.isFinite(now) ? now.toFixed(0) + ' ms' : 'over a second'} just after it, ${usual.toFixed(0)} ms as a rule${meanwhile}${rec.around()}`, 'limit')
        ms = Math.max(0.05, all - Math.max(wait, Number.isFinite(now) ? now : 0))
      }
    }
    alive()
    if (ms > set.limit / 5 || clocks.get(dev).list.length === PIECES) await readClock(q, dev)
    // Under the limit too a dear piece counts at its own stamps: a wait taken for work would hold every later piece of its march to the least number of rows.
    // Equal stamps, not before the last piece's end, are less than one step of the chip's clock. Over the limit on the wall they count as none.
    if (ms > set.limit / 5 && (rec.end > rec.begin || all <= set.limit && rec.end === rec.begin && rec.end !== undefined)) ms = Math.min(ms, Math.max(0.1, rec.ms))
    if (set.log) globalThis.gpuPiece?.(flying, +ms.toFixed(2), beside.size)
    if (set.log && (ms > 15 || lists.size > 1 && / rows (6[4-9]|7\d) to .*ks_(prim|classify)$/.test(flying))) await counters(q, dev, flying)
    if (ms > set.limit) stats.over++
    alive(); return ms
  }
  const tooLong = ms => { stop(`a piece of work that cannot be cut took ${ms.toFixed(0)} ms of its own, limit ${set.limit}; an empty submission takes ${wait.toFixed(0)} ms here${last?.around?.() ?? ''}${last?.beside ? `; memory: ${last.beside}` : ''}`, 'limit'); alive() }
  const note = (name, ms) => { if (!(ms <= dearest.get(name)?.ms)) dearest.set(name, { ms, chip: last }) }

  // ---- work other than marches: a piece is known by its pipeline or name and by its place among the same in one command buffer
  const times = new Map() // key -> { own: Map(place -> ms), worst }
  const timesOf = u => { let t = times.get(u.key); if (!t) times.set(u.key, t = { own: new Map(), worst: 0 }); return t }
  const known = u => !u.uncut && timesOf(u).own.has(u.place)
  anew = () => { for (const t of times.values()) t.own.clear(); for (const a of marches.values()) for (const m of a.values()) m.seen.clear() } // each piece alone once more, for a time of its own
  async function send(q, dev, list) {
    const count = new Map(); for (const u of list) { const n = count.get(u.key) ?? 0; u.place = n; count.set(u.key, n + 1) }
    for (let i = 0; i < list.length;) {
      if (list[i].march) { await march(q, dev, list[i]); i++; continue }
      const from = i++; let sum = timesOf(list[from]).worst
      if (known(list[from])) while (i < list.length && !list[i].march && sort(list[i]) === sort(list[from]) && known(list[i]) && sum + timesOf(list[i]).worst <= GOAL) sum += timesOf(list[i++]).worst
      const part = list.slice(from, i), ms = await run(q, dev, part)
      if (part.length === 1) {
        const t = timesOf(part[0]); t.own.set(part[0].place, ms); t.worst = Math.max(t.worst, ms); note(part[0].uncut ?? costName(part[0]), ms)
        if (ms > set.limit) tooLong(ms)
      } else if (ms > 2 * sum + 1 || ms > set.limit) { stats.again++; for (const u of part) timesOf(u).own.clear() } // dearer than it was: each alone again
    }
  }

  // ---- marches
  const marches = new Map() // key -> weight -> { row: the dearest row ever, at: where, seen: the row pairs that have been timed }
  let marchCount = 0, grown = 0
  /** The time of a piece of a march, for each kernel in it. small: exactly the least number of rows and one kernel alone, as sent; no smaller piece can be made. */
  function noteMarch(m, list, ms, at, small) {
    let k = marched.get(m); if (!k) marched.set(m, k = new Map())
    for (const { pipe } of list) {
      let c = k.get(pipe); if (!c) k.set(pipe, c = { name: `${m.name}, ${pipeName(pipe)}`, ms: 0, at: '' })
      if (ms > c.ms) { c.ms = ms; c.at = at; c.chip = last }
      if (small && !(ms <= c.small)) { c.small = ms; c.smallAt = at; c.smallChip = last }
    }
  }
  const memory = (key, weight) => { let a = marches.get(key); if (!a) marches.set(key, a = new Map()); let m = a.get(weight); if (!m) a.set(weight, m = { name: `march ${++marchCount}${weight === 1 ? '' : `, steps 1/${weight}`}`, row: 0, at: -1, seen: new Set() }); return m }
  async function march(q, dev, u) {
    const { key, weight, from, rows, draw } = u.march, m = memory(key, weight), L = set.least; let left = [[from, rows]]
    const forget = () => { stats.again++; m.seen.clear() }
    const piece = async (y, n) => {
      const list = [], p = new Pass(list, 'compute', { label: u.pass.label }); cutting = true; try { draw(p, y, n); p.end() } finally { cutting = false }
      const what = `${u.pass.label || 'march'} rows ${y} to ${y + n}${weight === 1 ? '' : `, steps 1/${weight}`}`, pairs = Array.from({ length: Math.ceil(n / L) }, (_, i) => Math.floor(y / L) + i)
      const guess = m.row * n, timed = guess <= GOAL && pairs.every(k => m.seen.has(k)) // the kernels of dear rows are not put together either
      let ms = 0, most = 0
      if (timed) noteMarch(m, list, ms = most = await run(q, dev, list, what, true), `rows ${y} to ${y + n} with ${list.length} kernels`, false)
      else for (const x of list) {
        const t = await run(q, dev, [x], `${what}, ${pipeName(x.pipe)}`, true); if (set.log && t > 15 && t <= set.limit) await run(q, dev, [x], `${what} again, ${pipeName(x.pipe)}`); ms += t; most = Math.max(most, t)
        noteMarch(m, [x], t, `rows ${y} to ${y + n} alone`, n === L) // a last strip of one row is half of one
      }
      if (ms / n > m.row) { m.row = ms / n; m.at = y }
      // Dearer than it ever was, or too long: the rest goes in the smallest pieces again. The smallest, one kernel of it alone, cannot be cut.
      if (timed && (ms > 2 * guess + 1 || ms > set.limit)) forget()
      else if (!timed && most > set.limit) { if (n <= L) tooLong(most); else forget() }
      else for (const k of pairs) m.seen.add(k)
      return ms
    }
    // The dearest rows of last time go first and alone: if the picture has become dearer, they tell.
    if (m.seen.size && m.at >= from && m.at + L <= from + rows) {
      const y = m.at, was = m.row, ms = await piece(y, L); left = [[from, y - from], [y + L, from + rows - y - L]]
      if (ms / L > 1.5 * was + 0.1) forget()
    }
    for (const [a, c] of left) for (let y = a; y < a + c;) {
      let n = Math.min(L, a + c - y)
      // As many rows as have been timed, counted at the dearest row there ever was.
      const room = Math.min(set.most, a + c - y, Math.floor(GOAL / Math.max(m.row, 1e-6) / L) * L)
      if (m.seen.has(Math.floor(y / L))) while (n < room && m.seen.has(Math.floor((y + n) / L))) n = Math.min(room, n + L)
      await piece(y, n); y += n
    }
    if (set.log && lists.size > 1 && (m.whole = (m.whole ?? 0) + 1) === 2 && grown++ < 3) await grow(q, dev, u)
    m.row *= 0.98 // a time that others made long is forgotten in the end
  }
  /**
   * Log only: the same place of a march in pieces of twice the rows each time, a kernel a piece. A small piece lasts as long as its slowest ray and leaves
   * most of the chip idle, so the cost of a whole march is what the large ones show. Each step is at most twice the last; it ends where that could pass the limit.
   */
  async function grow(q, dev, u) {
    const { from, rows, draw } = u.march, mid = from + (rows >> 1)
    for (let n = 2, worst = 0; n <= rows && 2.2 * worst < set.limit; n *= 2) {
      const y = Math.max(from, Math.floor((mid - n / 2) / 2) * 2), list = [], p = new Pass(list, 'compute', { label: u.pass.label }); cutting = true; try { draw(p, y, Math.min(n, from + rows - y)); p.end() } finally { cutting = false }
      worst = 0
      for (const x of list) { const ms = await run(q, dev, [x], `grown ${n} rows from ${y}, ${pipeName(x.pipe)}`, true); await readClock(q, dev, set.stall); if (last.end > last.begin) globalThis.gpuPiece?.(`chip of grown ${n} rows from ${y}, ${pipeName(x.pipe)}`, +last.ms.toFixed(2), 0); worst = Math.max(worst, ms) }
    }
  }
  function encode(dev, units, clock) {
    const enc = call(GPUDevice, 'createCommandEncoder', dev), final = units[units.length - 1]
    const stamp = (first, end) => clock && !clock.page && (first || end) ? { querySet: clock.querySet, ...first && { beginningOfPassWriteIndex: clock.at }, ...end && { endOfPassWriteIndex: clock.at + 1 } } : undefined
    let pass = null, of = null
    const close = () => { pass?.end(); pass = of = null }
    for (const u of units) {
      if (u.kind === 'compute') {
        if (of !== u.pass) {
          close(); of = u.pass
          const end = units.findLast(x => x.pass === of), t = of.desc?.timestampWrites, w = t && { querySet: t.querySet }
          if (t && u.first && t.beginningOfPassWriteIndex !== undefined) w.beginningOfPassWriteIndex = t.beginningOfPassWriteIndex
          if (t && end.last && t.endOfPassWriteIndex !== undefined) w.endOfPassWriteIndex = t.endOfPassWriteIndex
          pass = enc.beginComputePass({ ...of.desc, timestampWrites: w ? Object.keys(w).length > 1 ? w : undefined : stamp(u === units[0], of === final.pass) })
        }
        if (!u.name) continue
        pass.setPipeline(u.pipe); for (const [i, a] of u.groups) pass.setBindGroup(i, ...a)
        pass[u.name](...u.a)
      } else if (u.kind === 'render') { close(); const s = stamp(u === units[0], u === final), r = enc.beginRenderPass(s ? { ...u.desc, timestampWrites: s } : u.desc); for (const [n, a] of u.ops) r[n](...a); r.end() }
      else { close(); enc[u.name](...u.a) }
    }
    close()
    // The page's own stamps are taken at once: the next frame writes over them.
    if (clock?.page) [clock.page.beginningOfPassWriteIndex, clock.page.endOfPassWriteIndex].forEach((i, k) => enc.resolveQuerySet(clock.page.querySet, i, 1, clock.to, 256 * clock.at + 256 * k))
    return enc.finish()
  }
  async function pump() {
    try {
      do {
        while (queue.length) { await null; const j = queue.shift(); if (j) await j.f() }
        if (waiting.length) for (const dev of clocks.keys()) await readClock(dev.queue, dev)
      } while (queue.length)
    } catch (e) { if (!dead) stop(e.message) }
    running = null; const w = waiting; waiting = []; for (const r of w) r()
  }
  const owner = new WeakMap() // queue -> device
  wrap(GPUAdapter, 'requestDevice', async function (old, desc, ...a) {
    if (!desc?.requiredFeatures && this.features?.has('timestamp-query')) desc = { ...desc, requiredFeatures: ['timestamp-query'] } // a page with a list of its own keeps it
    const d = await old.call(this, desc, ...a); owner.set(d.queue, d); clockOf(d); return d
  })
  wrap(GPUQueue, 'submit', function (_, list) { for (const c of list) add({ f: () => send(this, owner.get(this), c.units) }) })
  wrap(GPUQueue, 'writeBuffer', function (_, b, at, data, from, n) {
    const view = ArrayBuffer.isView(data), size = view ? data.BYTES_PER_ELEMENT ?? 1 : 1, o = (from ?? 0) * size, all = data.byteLength - o
    const start = (view ? data.byteOffset : 0) + o, copy = (view ? data.buffer : data).slice(start, start + (n === undefined ? all : n * size))
    const tell = () => { if (large(b)) heard.push(`${(copy.byteLength / MB).toFixed(1)} MB written into ${using(b)}`) }
    if (set.log) heardWrite(b, at, copy)
    if (cutting) call(GPUQueue, 'writeBuffer', this, b, at, copy) // a march being cut: all that came before it is done
    else add({ f: () => { tell(); call(GPUQueue, 'writeBuffer', this, b, at, copy) } })
  })
  wrap(GPUQueue, 'writeTexture', function (_, to, data, layout, size) { const view = ArrayBuffer.isView(data), copy = view ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0); add({ f: () => call(GPUQueue, 'writeTexture', this, to, copy, layout, size) }) })
  wrap(GPUQueue, 'onSubmittedWorkDone', function () { return later(() => { }) })
  wrap(GPUBuffer, 'mapAsync', function (old, ...a) { return later(() => old.apply(this, a)) })
  // What is thrown away may still be waited for.
  for (const C of [GPUBuffer, GPUTexture]) wrap(C, 'destroy', function (old) { const end = () => { gone(this); old.call(this) }; if (dead || !queue.length && !running) end(); else queue.push({ f: end }) })

  // ---------------------------------------------------------------- the canvas: a texture of the page's own, read back when asked
  const shown = new WeakMap(), canvases = new WeakSet()
  wrap(GPUCanvasContext, 'configure', function (old, c) { canvases.add(this.canvas); shown.set(this, { ...c }); return old.call(this, c) })
  wrap(GPUCanvasContext, 'getCurrentTexture', function () {
    const s = shown.get(this), { width, height } = this.canvas
    if (s.tex?.width !== width || s.tex.height !== height) { s.tex?.destroy(); s.tex = s.device.createTexture({ label: 'canvas', size: [width, height], format: s.format, viewFormats: s.viewFormats ?? [], usage: 0x10 | 0x1 | 0x4 }) }
    return s.tex
  })
  if (globalThis.CanvasRenderingContext2D) wrap(CanvasRenderingContext2D, 'drawImage', function (old, from, ...a) { if (canvases.has(from)) throw Error('a paced page draws its canvas later: use paced.pixels(canvas)'); return old.call(this, from, ...a) })
  /** What the canvas shows once all that was sent is done: RGBA, 8 bits. */
  globalThis.paced.pixels = async canvas => {
    const s = shown.get(canvas.getContext('webgpu')), { width: w, height: h } = s.tex, row = Math.ceil(w * 4 / 256) * 256
    if (!/^(bgra|rgba)8unorm$/.test(s.format)) throw Error('canvas format ' + s.format)
    const b = s.device.createBuffer({ size: row * h, usage: 9 }), e = s.device.createCommandEncoder()
    e.copyTextureToBuffer({ texture: s.tex }, { buffer: b, bytesPerRow: row }, [w, h]); s.device.queue.submit([e.finish()]); await b.mapAsync(1)
    const x = new Uint8Array(b.getMappedRange()), out = new Uint8ClampedArray(4 * w * h), swap = s.format[0] === 'b' ? 2 : 0
    for (let y = 0, o = 0; y < h; y++) for (let i = y * row, end = i + 4 * w; i < end; i += 4, o += 4) { out[o] = x[i + swap]; out[o + 1] = x[i + 1]; out[o + 2] = x[i + 2 - swap]; out[o + 3] = 255 }
    b.unmap(); b.destroy(); return out
  }
  globalThis.paced.draws = canvas => canvases.has(canvas) && !!shown.get(canvas.getContext('webgpu'))?.tex
  globalThis.paced.idle = idle
  // The page's own loop waits too, or its frames would pile up.
  const raf = globalThis.requestAnimationFrame?.bind(globalThis), wish = new Map(); let next = 1
  if (raf) {
    globalThis.requestAnimationFrame = f => { const id = -next++; wish.set(id, f); void idle().then(() => raf(t => { const g = wish.get(id); wish.delete(id); if (!dead) g?.(t) })); return id }
    const cancel = globalThis.cancelAnimationFrame.bind(globalThis); globalThis.cancelAnimationFrame = id => { if (!wish.delete(id)) cancel(id) }
  }
})()
