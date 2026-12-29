// The dust of a view in thin depth slices, seen from several eyes: light, column and distance of every slice, as numbers. From these any way of storing
// a shell and of moving it for another eye can be tried on the processor (tools/shell-depths.py) against the slices as that eye sees them.
// args: size, focal (px of the whole picture), from, to (kpc), n slices, moves (kpc along the track).
const U = 2.6 / .55, unit = Math.hypot(...cam.cameraFrame(poseAt('move', 1)).eye.map((x, i) => x - cam.cameraFrame(poseAt('move', 0)).eye[i])), N = args.n ?? 16
const pose = kpc => { const c = poseAt('move', kpc / U / unit); c.fovYDeg = 360 / Math.PI * Math.atan(H / 2 / args.focal); return c }
const rs = Array.from({ length: N }, (_, i) => args.from / U * (args.to / args.from) ** (i / N))
Object.assign(d.closure, { near: rs[0], shells: N, fullShells: N, twoCopies: N, shellScale: 1 }, args.opt ?? {}); d.pages?.destroy(); d.pages = null; d.wantPages = ''; o.opticalFrame = null
await settle(pose(0)); await meter(pose(0)); frame(pose(0)); const pg = d.pages; pg.frame = () => false
log('focal', cam.cameraFocalPx(pose(0)), 'store', pg.shells[0].w, pg.shells[0].h, 'capped so far', await cutShort())
const code = `@group(0) @binding(0) var l: texture_2d_array<f32>; @group(0) @binding(1) var x: texture_2d_array<f32>; @group(0) @binding(2) var p: texture_2d_array<f32>; @group(0) @binding(3) var<storage, read_write> o: array<vec4f>; @group(0) @binding(4) var<uniform> u: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.x || g.y >= u.y) { return; } let c = vec2i(g.xy); let e = textureLoad(l, c, u.z, 0).xyz; let q = textureLoad(p, c, u.z, 0); o[g.y * u.x + g.x] = vec4f((e.x + e.y + e.z) / 3.0, textureLoad(x, c, u.z, 0).x, q.x, q.y); }`
const pipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code }), entryPoint: 'main' } })
const out = { view: args.view, focal: args.focal / 2, radii: rs.map(r => r * U), moves: args.moves, w: pg.shells[0].w, h: pg.shells[0].h, cut: [], k: [...d.obsNow.slice(36, 39)], dust: d.obsNow[29], eyes: args.moves.map(m => cam.cameraFrame(pose(m)).eye.map(x => x * U)), rot: [...cam.cameraRotationMatrix(pose(0))] }
for (const [i, m] of args.moves.entries()) { const t0 = performance.now(); await settle(pose(m), true); await cutShort()
  for (const s of pg.shells) s.back.camera = null; pg.shells.forEach((s, j) => { s.radius = rs[j] })
  for (let j = N - 1; j >= 0; j--) pg.start(j, pose(m), args.slices ?? 4, pg.shells[j + 1]?.back ?? null, d.obsNow, 1)
  pg.planned = false; while (pg.shells.some(s => s.at < s.high)) { const e = dev.createCommandEncoder(); pg.build(e, d.vt.bindGroup(), A, d.obsNow); q.submit([e.finish()]); await idle(); check() }
  pg.shells.forEach(s => pg.swap(s)); pg.changed.clear(); pg.fading = 0; pg.base = 0; out.cut.push(await cutShort())
  for (let j = 0; j < N; j++) { const s = pg.shells[j], n = s.w * s.h * 16, b = dev.createBuffer({ size: n, usage: 132 }), r = dev.createBuffer({ size: n, usage: 9 }), u = dev.createBuffer({ size: 16, usage: 72 }); q.writeBuffer(u, 0, Uint32Array.of(s.w, s.h, s.front.layer, 0))
    const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pipe); c.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...pg.tex.slice(0, 3).map((t, k) => ({ binding: k, resource: t.createView({ dimension: '2d-array' }) })), { binding: 3, resource: { buffer: b } }, { binding: 4, resource: { buffer: u } }] })); c.dispatchWorkgroups(Math.ceil(s.w / 8), Math.ceil(s.h / 8)); c.end(); e.copyBufferToBuffer(b, 0, r, 0, n); q.submit([e.finish()]); await r.mapAsync(1)
    const a = new Uint8Array(r.getMappedRange()); let t = ''; for (let k = 0; k < a.length; k += 32768) t += String.fromCharCode(...a.subarray(k, k + 32768)); await window.ccSave(`slices-${args.view}-${i}-${j}.f32`, btoa(t)); r.unmap(); for (const z of [b, r, u]) z.destroy() }
  log('eye', i, m, 'kpc', Math.round((performance.now() - t0) / 1000), 's, capped rays', out.cut.at(-1)); await window.ccPart(JSON.stringify(out)) }
return out
