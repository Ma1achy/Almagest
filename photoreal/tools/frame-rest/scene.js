// The scene pass taken apart: its GPU time with one part switched off, on one still camera; and frames per second in motion with nothing waited on but two frames in flight.
const pose = i => poseAt('move', i), S = window.__scene, out = { view: args.view, ms: {}, flow: {} }
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 16, usage: 9 })
const off = { stars: ['foreground_stars'], nearby: args.build === 'base' ? ['local_candidates', 'local_group'] : ['local_group'], field: ['tiled_field'], dust: ['foreground'], arcs: ['eval_calibrated_lensed_sources_rgss'], members: ['eval_cluster_member_galaxies'] }
const zero = { local_candidates: 'return;', foreground: 'return vec4f(0);' }
let source // before our own variants pass the hook that keeps it
function variant(names) { let c = source; for (const n of names) { const r = new RegExp('fn ' + n + '\\s*\\([\\s\\S]*?\\{'), m = c.match(r); if (!m) throw Error('no ' + n); c = c.replace(r, x => x + ' if (obs.flux_cfg.x > 0.) { ' + (zero[n] ?? 'return vec3f(0);') + ' } ') } return c }
const pipe = (code, entry = 'scene_tiles') => dev.createComputePipelineAsync({ layout: 'auto', compute: { module: dev.createShaderModule({ code }), entryPoint: entry } })
await settle(pose(0)); await production(pose(0), 4); check(); if (!S.scene || !S.cells) throw Error('scene pass not seen')
source = S.code
const pipes = { cells: await pipe(source, 'sky_cells_pass'), whole: await pipe(source) }
if (S.knots) Object.assign(pipes, { knots: await pipe(source, 'field_knots'), tests: await pipe(source, 'field_tests') })
const groups = { cells: [W / 16, H / 16], knots: [256], tests: [W / 128, H / 128] }, tiles = k => !groups[k] // the rest draw whole pixels
for (const k of Object.keys(off)) pipes['no ' + k] = await pipe(variant(off[k]))
pipes['whole again'] = await pipe(source + '\n// again'); pipes.none = await pipe(variant(Object.values(off).flat()))
// The telescope may have been rebuilt meanwhile: render moving frames (they pack light), then bind everything at once, writing into a plane
// of our own so that what each variant wrote can be compared with the whole's.
await settle(pose(0)); for (let i = 0; i < 4; i++) { frame(pose(i)); await idle() } check()
const size = S.scene.find(e => e.binding === 16).resource.buffer.size, plane = dev.createBuffer({ size, usage: 132 }), copyOf = dev.createBuffer({ size, usage: 9 })
const bound = S.scene.map(e => e.binding === 16 ? { binding: 16, resource: { buffer: plane } } : e)
const parts = Object.fromEntries(Object.entries(pipes).map(([k, p]) => [k, [p, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: tiles(k) ? bound : S[k] })]])); check()
const words = async () => { const e = dev.createCommandEncoder(); e.copyBufferToBuffer(plane, 0, copyOf, 0, size); submit([e.finish()]); await copyOf.mapAsync(1); const x = new Uint32Array(copyOf.getMappedRange().slice(0)); copyOf.unmap(); return x }
const time = async (k, [pipe, bg] = parts[k]) => { const e = dev.createCommandEncoder(), p = e.beginComputePass({ timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }); p.setPipeline(pipe); p.setBindGroup(0, bg)
  for (let i = 0; i < 4; i++) p.dispatchWorkgroups(...(groups[k] ?? [W / 8, H / 8]).map(Math.ceil)); p.end(); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); submit([e.finish()]); await rb.mapAsync(1); const x = new BigUint64Array(rb.getMappedRange().slice(0)); rb.unmap(); return Number(x[1] - x[0]) / 4e6 }
for (const k in parts) out.ms[k] = []
out.differ = {}; await time('whole'); const truth = await words()
for (const k in parts) if (tiles(k)) { await time(k); const x = await words(); let n = 0; for (let i = 0; i < x.length; i++) n += x[i] !== truth[i]; out.differ[k] = +(100 * n / x.length).toFixed(3) } log(args.view, 'words changed, %', out.differ)
for (let i = 0; i < 24; i++) for (const k of Object.keys(parts).sort(() => Math.random() - .5)) { const t = await time(k); if (i > 3) out.ms[k].push(t) }
check(); const q2 = a => { a = a.slice().sort((x, y) => x - y); return [a[a.length >> 1], a[a.length >> 3]].map(x => +x.toFixed(2)) }
log(args.view, 'ms per dispatch, median and fast eighth', Object.fromEntries(Object.entries(out.ms).map(([k, a]) => [k, q2(a)])))
if (args.flow) { await settle(pose(0)); const wait = [], at = [], t0 = performance.now(); let i = 0
  while (performance.now() - t0 < 1e4) { i++; const k = i % 400; frame(pose(k < 200 ? k : 400 - k)); wait.push(idle().then(() => at.push(performance.now()))); if (wait.length > 1) await wait.shift() }
  await Promise.all(wait); check(); const gap = at.slice(1).map((t, j) => t - at[j]).sort((x, y) => x - y), g = p => gap[Math.floor(gap.length * p)]
  out.flow = { fps: at.length / (at.at(-1) - t0) * 1e3, p50: g(.5), p95: g(.95), worst: gap.at(-1) }; log(args.view, 'in motion', out.flow) }
return out
