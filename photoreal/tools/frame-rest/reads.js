// What reading a page costs in counts: texels a pixel's search walks where the page is empty, and the most in its 8 x 8 group, which the rest of the group waits for.
const pose = i => poseAt('move', i), S = window.__scene, pg = d.pages, out = { view: args.view, frames: [] }
const sub = (c, a, b) => { if (!c.includes(a)) throw Error('no ' + a); return c.replace(a, b) }
let c = sub(S.read, 'let h = mix(h0, h1, i / n);', 'n_steps += 1u; let h = mix(h0, h1, i / n);')
c = sub(c, 'let n = min(ceil(length(h1 - h0)), CL_SEEK);', 'let n = min(ceil(length(h1 - h0)), CL_SEEK); n_calls += 1u;')
c = sub(c, 'textureStore(out_a, id.xy, a);', 'count[id.y*dims.x+id.x] = n_steps | (n_calls << 12u) | (1u << 16u) | (u32(t.x == 0.0 && all(t.yzw == vec3f(0.0))) << 17u); textureStore(out_a, id.xy, a);')
c = sub(c, '@compute', 'var<private> n_steps = 0u; var<private> n_calls = 0u; @group(0) @binding(20) var<storage,read_write> count: array<u32>;\n@compute')
const whole = sub(c, 'if (((textureLoad(t_full, q / CL_TILE, 0).x >> k) & 1u) == 0u) {', 'if (((textureLoad(t_full, q / CL_TILE, 0).x >> k) & 1u) > 1u) {') // reads every texel of the track
const pipes = { 'every texel': await pipeline(whole, 'main'), 'empty tiles skipped': await pipeline(c, 'main') }, buf = dev.createBuffer({ size: 4 * w * h, usage: 140 }), pitch = Math.ceil(w / 16) * 256
const rb = dev.createBuffer({ size: 4 * w * h, usage: 9 }), planes = dev.createBuffer({ size: 3 * pitch * h, usage: 9 })
const spare = pg.shown.map(t => dev.createTexture({ size: [w, h], format: t.format, usage: 15 }))
await settle(pose(0)); for (let i = 1; i <= 90; i++) { frame(pose(i)); await idle(); if (i < 40 || i % 10) continue; check(); const row = { i }; let before; out.frames.push(row)
  for (const [name, p] of Object.entries(pipes)) {
  const e = S.of.get(pg.front.readBg).map(x => x.binding >= 4 && x.binding <= 6 ? { binding: x.binding, resource: spare[x.binding - 4].createView() } : x), enc = dev.createCommandEncoder(); enc.clearBuffer(buf); const q0 = enc.beginComputePass()
  q0.setPipeline(p); q0.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [...e, { binding: 20, resource: { buffer: buf } }] })); q0.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); q0.end(); enc.copyBufferToBuffer(buf, 0, rb, 0, buf.size)
  spare.forEach((t, j) => enc.copyTextureToBuffer({ texture: t }, { buffer: planes, offset: j * pitch * h, bytesPerRow: pitch, rowsPerImage: h }, [w, h])); submit([enc.finish()])
  await rb.mapAsync(1); const a = new Uint32Array(rb.getMappedRange().slice(0)); rb.unmap(); await planes.mapAsync(1); const x = new Uint32Array(planes.getMappedRange().slice(0)); planes.unmap(); check()
  if (before) { let n = 0; for (let j = 0; j < x.length; j++) n += x[j] !== before[j]; row['words that differ'] = n } before = x
  let steps = 0, calls = 0, covered = 0, empty = 0, inEmpty = 0, wait = 0
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { let m = 0, n = 0; for (let j = y; j < Math.min(h, y + 8); j++) for (let k = x; k < Math.min(w, x + 8); k++) { const v = a[j * w + k], s = v & 4095; steps += s; calls += v >> 12 & 15; covered += v >> 16 & 1; empty += v >> 17 & 1; if (v >> 17 & 1) inEmpty += s; m = Math.max(m, s); n++ } wait += m * n }
  const N = w * h, r = x => +(x / N).toFixed(3); row[name] = { 'texels searched per pixel': r(steps), 'with group waits': r(wait), searches: r(calls), 'on pixels left empty': r(inEmpty), 'pixels left empty': r(empty), 'rays the page lacks': +(1 - covered / N).toFixed(5) } } }
for (const r of out.frames) log(args.view, r)
// Where a march's steps go: steps and light of every ray of this camera, by how bright the brightest ray of its tile is.
const mcode = sub(S.march, '_ = m_march(xp, r0, r1);', 'cc_steps = m_march(xp, r0, r1);') + `
var<private> cc_steps = 0u;
@group(3) @binding(0) var<storage,read_write> cc_out: array<vec2f>;
@compute @workgroup_size(16, 2, 1) fn cc_count(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(out_t); if (any(id.xy >= size)) { return; }
  cl_ray_march(id.xy, cl_point(id.xy, 0u), vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) - cl.now.at.xyz, 0u);
  var light = 0.0; var tr = 1.0; let k = dv_lum(obs.k_ext_flags.xyz);
  for (var j = 0u; j < CL_K; j++) { light += tr * dv_lum(sg_E[j]); tr *= exp(-k * sg_tau[j]); }
  cc_out[id.y * size.x + id.x] = vec2f(f32(cc_steps), light);
}`
const L3 = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: 4, buffer: { type: 'storage' } }] }), cb = dev.createBuffer({ size: 8 * w * h, usage: 132 }), cr = dev.createBuffer({ size: 8 * w * h, usage: 9 }), mod = dev.createShaderModule({ code: mcode })
for (const m of (await mod.getCompilationInfo()).messages) if (m.type === 'error') throw Error(m.lineNum + ' ' + m.message)
const mp = await dev.createComputePipelineAsync({ layout: dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.closurePipes.uL, L3] }), compute: { module: mod, entryPoint: 'cc_count', constants: { DV_SEGMENTED: 1 } } })
{ const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(d.froxelPipe); c.setBindGroup(0, d.froxelBg); c.setBindGroup(1, d.vt.bindGroup()); c.dispatchWorkgroups(Math.ceil(d.froxelTex.width / 8), Math.ceil(d.froxelTex.height / 8), d.froxelTex.depthOrArrayLayers)
  c.setPipeline(mp); c.setBindGroup(0, d.closureFillBg); c.setBindGroup(1, d.vt.bindGroup()); c.setBindGroup(2, pg.front.fillU); c.setBindGroup(3, dev.createBindGroup({ layout: L3, entries: [{ binding: 0, resource: { buffer: cb } }] })); c.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(h / 2)); c.end(); e.copyBufferToBuffer(cb, 0, cr, 0, cr.size); submit([e.finish()]) }
await cr.mapAsync(1); check(); const ray = new Float32Array(cr.getMappedRange().slice(0)), tiles = []
for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { let n = 0, m = 0, most = 0, rays = 0; for (let j = y; j < Math.min(h, y + 8); j++) for (let k = x; k < Math.min(w, x + 8); k++) { const i = 2 * (j * w + k); n += ray[i]; most = Math.max(most, ray[i]); m = Math.max(m, ray[i + 1]); rays++ } tiles.push([m, n, most * rays]) }
const top = tiles.map(t => t[0]).sort((a, b) => a - b)[Math.floor(tiles.length * .999)], all = tiles.reduce((a, t) => a + t[1], 0), waits = tiles.reduce((a, t) => a + t[2], 0)
out.steps = { 'steps per ray': +(all / w / h).toFixed(1), 'share of tiles / of steps / of steps with group waits, under': Object.fromEntries([1e-6, 1e-5, 1e-4, 1e-3, 1e-2, .1].map(g => { const f = tiles.filter(t => t[0] < g * top); return [g, [f.length / tiles.length, f.reduce((a, t) => a + t[1], 0) / all, f.reduce((a, t) => a + t[2], 0) / waits].map(x => +(100 * x).toFixed(1))] })) }
log(args.view, out.steps); return out
