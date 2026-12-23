// GPU timestamps, exclusive lock: today's march, partial marches by depth, and the cached read.
const qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), res = dev.createBuffer({ size: 256, usage: 516 }), rb = dev.createBuffer({ size: 256, usage: 9 })
const T = { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }, NR = w * h
async function time(rec) {
  const e = dev.createCommandEncoder(); rec(e); e.resolveQuerySet(qs, 0, 2, res, 0); e.copyBufferToBuffer(res, 0, rb, 0, 16); q.submit([e.finish()])
  await rb.mapAsync(1); check(); const t = new BigUint64Array(rb.getMappedRange()), x = Number(t[1] - t[0]); rb.unmap(); return x / NR // ns per march ray
}
const S = newSet(), pose = poseAt('move', 1)
await settle(pose)
const froxel = p => { p.setPipeline(d.froxelPipe); p.setBindGroup(0, d.froxelBg); p.setBindGroup(1, d.vt.bindGroup()); p.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers) }
const arms = {}
arms.production = () => time(e => { d.ensureBands(1); d.timedFrame = 0; d.lastFrame = 0; d.froxelDirty = true; d.encodeUnits(e, [[0, 0]], T) })
arms.production_again = arms.production
const view = t => t.createView({ dimension: '2d-array' })
function march(lo, hi) {
  const b = ub(16 + 64 + 16 + 1024), f = new Float32Array(280), u = new Uint32Array(f.buffer)
  f.set([...(inside ? eyeA : normalA), .12]); f.set(radii, 4); u.set([0, 1, inside ? 1 : 9, lo | hi << 8], 20); f.set([halton(1, 5), halton(1, 2), halton(1, 3), 0], 24); q.writeBuffer(b, 0, f)
  const bg = dev.createBindGroup({ layout: buildL, entries: [[0, { buffer: o.obsBuf }], [1, { buffer: d.clipBuf }], [6, { buffer: d.dustEmit }], [9, d.sampler], [10, { buffer: d.starPeak }], [12, view(S.dist)], [13, view(S.steps)], [30, view(S.seg)], [20, d.starMap.createView()], [21, d.mapSampler], [26, { buffer: accB }], [31, { buffer: d.blue }], [32, d.froxelTex.createView()]].map(([binding, resource]) => ({ binding, resource })) })
  const g2 = dev.createBindGroup({ layout: bandL, entries: [{ binding: 0, resource: { buffer: bandB[0] } }, { binding: 2, resource: { buffer: b } }] })
  return () => time(e => { const p = e.beginComputePass({ timestampWrites: T }); froxel(p); p.setPipeline(buildP); p.setBindGroup(0, bg); p.setBindGroup(1, d.vt.bindGroup()); p.setBindGroup(2, g2); p.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(h / 2)); p.end() })
}
arms.build = march(0, 16); for (const m of [1, 4, 6, 8, 10, 12]) arms['near' + m] = march(0, m); for (const m of [6, 8, 10, 12, 14]) arms['far' + m] = march(m, 16)
arms.none = march(0, 0) // replaced below: one empty segment, the fixed cost of a dispatch over every ray
arms.none = march(15, 15)
// Cached read.
const module = dev.createShaderModule({ code: SRC.warm }), smpL = dev.createSampler({ minFilter: 'linear', magFilter: 'linear' })
await build(S, { n: 4 })
const pack = await pipeline(`@group(0) @binding(0) var a: texture_2d_array<f32>; @group(0) @binding(1) var b: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var c: texture_2d_array<f32>; @group(0) @binding(3) var e: texture_storage_2d_array<r32float, write>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3u) { let n = textureDimensions(b).xy; if (any(g.xy >= n)) { return; } let p = g.xy * textureDimensions(a).xy / n;
 textureStore(b, g.xy, g.z, textureLoad(a, p, g.z, 0) * vec4f(vec3f(1e-3), 1.0)); textureStore(e, g.xy, g.z, textureLoad(c, p, g.z, 0)); }`, 'main')
q.writeBuffer(comB, 0, camUniform(pose))
for (const div of [1, 2, 4]) { // stored grid: every ray, every second and every fourth along each axis
  const ww = Math.ceil(w / div), hh = Math.ceil(h / div)
  const mk = format => dev.createTexture({ size: [ww, hh, 16], format, usage: 15 }), a = mk('rgba16float'), b = mk('r32float')
  const e = dev.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pack); p.setBindGroup(0, dev.createBindGroup({ layout: pack.getBindGroupLayout(0), entries: [S.seg, a, S.dist, b].map((t, binding) => ({ binding, resource: view(t) })) })); p.dispatchWorkgroups(Math.ceil(ww / 8), Math.ceil(hh / 8), 16); p.end(); q.submit([e.finish()])
  for (const K of [4, 8, 16]) {
    const pipe = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main', constants: { KN: K } } })
    const bg = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ buffer: comB }, view(a), view(b), smpL, ...d.mean.map(t => t.createView())].map((resource, binding) => ({ binding, resource })) })
    for (const tent of div === 1 ? [0, 1] : [1]) arms[`read_k${K}_1in${div * div}${tent ? '_tent' : ''}`] = () => time(e => { const p = e.beginComputePass({ timestampWrites: T }); p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); if (tent) { p.setPipeline(d.spatialPipe); p.setBindGroup(0, d.tentBg); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)) } p.end() })
  }
}
const names = Object.keys(arms), rows = Object.fromEntries(names.map(n => [n, []]))
for (let i = -2; i < 9; i++) for (const n of i & 1 ? names : [...names].reverse()) { const x = await arms[n](); if (i >= 0) rows[n].push(x) }
const med = a => [...a].sort((x, y) => x - y)[a.length >> 1], out = { view: args.view, rays: NR, unit: 'ns per march ray', med: {}, lo: {}, hi: {} }
for (const n of names) { out.med[n] = +med(rows[n]).toFixed(2); out.lo[n] = +Math.min(...rows[n]).toFixed(2); out.hi[n] = +Math.max(...rows[n]).toFixed(2) }
log('bench', out.med); log('lo', out.lo); log('hi', out.hi)
return out
