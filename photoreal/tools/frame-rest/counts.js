// What work a view holds, in counts that a busy machine cannot spoil: its tiles of 16 pixels by what lies in them, and the dust samples of a whole march and of moving frames.
const pose = i => poseAt('move', i), S = window.__scene, out = { view: args.view }
const count = async n => { d.vt.resetStats(); await n(); const s = await d.vt.readStats(); return s }
await settle(pose(0)); await production(pose(0), 1); check(); d.vtCount = true
const f = d.pages?.frame; if (d.pages) d.pages.frame = () => false
out.whole = await count(() => production(pose(0), 1)); if (d.pages) d.pages.frame = f // one ray for every march pixel
out.rays = w * h; out.moving = []
if (args.view !== 'sun') { await settle(pose(0)); for (let i = 1; i <= 90; i++) { const s = await count(async () => { frame(pose(i)); await idle() }), b = d.pages?.back; out.moving.push([s.samples, s.spans, d.pages?.stats.pages ?? 0, b?.points ?? 0, b?.rows?.length ?? 0, d.pages?.stats.fills ?? 0, d.paged ? 1 : 0, b?.pairs ?? 0]) } }
d.vtCount = false; check()
// The scene pass's own inputs, as the last moving frame left them.
const E = Object.fromEntries(S.scene.map(e => [e.binding, e.resource])), cols = Math.ceil(W / 16), rows = Math.ceil(H / 16), tilesBuf = dev.createBuffer({ size: cols * rows * 16, usage: 132 }), rb = dev.createBuffer({ size: cols * rows * 16, usage: 9 })
const p = await dev.createComputePipelineAsync({ layout: 'auto', compute: { entryPoint: 'main', module: dev.createShaderModule({ code: `
@group(0) @binding(0) var dv: texture_2d<f32>;
@group(0) @binding(1) var<storage,read> points: array<u32>;
@group(0) @binding(2) var<storage,read> prepared: array<vec4u>;
@group(0) @binding(3) var<storage,read> field: array<vec4f>;
@group(0) @binding(4) var<storage,read_write> tiles: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${cols}u || id.y >= ${rows}u) { return; }
  let i = id.y*${cols}u+id.x; var light = 0.; var depth = 0.;
  // The scene interpolates, so a tile also needs the ring round its own 8 x 8 march pixels.
  for (var y=-1; y<9; y++) { for (var x=-1; x<9; x++) { let t = textureLoad(dv,clamp(vec2i(id.xy)*8+vec2i(x,y),vec2i(0),vec2i(textureDimensions(dv))-1),0); light = max(light,max(t.y,max(t.z,t.w))); depth = max(depth,t.x); } }
  let base = u32(field[3].w+field[u32(field[3].w)].w); let lists = field[base+1u+i]; let near = prepared[6u*16384u+i];
  tiles[i] = vec4f(light,depth,f32(min(points[i],1u)+2u*u32(any(near.xy!=vec2u(0)))+4u*near.z),lists.w);
}` }) } })
{ const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [E[21], E[22], E[26], E[4], { buffer: tilesBuf }].map((resource, binding) => ({ binding, resource })) })); c.dispatchWorkgroups(Math.ceil(cols / 8), Math.ceil(rows / 8)); c.end(); e.copyBufferToBuffer(tilesBuf, 0, rb, 0, rb.size); submit([e.finish()]) }
await rb.mapAsync(1); check(); const t = new Float32Array(rb.getMappedRange().slice(0)), N = cols * rows, peak = Float32Array.from({ length: N }, (_, i) => t[4 * i]).sort()[Math.floor(N * .999)]
const share = g => { let n = 0; for (let i = 0; i < N; i++) n += g(t[4 * i] / peak, t[4 * i + 1], t[4 * i + 2], t[4 * i + 3]) ? 1 : 0; return +(100 * n / N).toFixed(1) }
out.tiles = { count: N, 'no galaxy light or dust at all': share((l, x) => l === 0 && x === 0), 'galaxy under 1e-6 of peak': share(l => l < 1e-6), 'under 1e-5': share(l => l < 1e-5), 'under 1e-4': share(l => l < 1e-4), 'under 1e-3': share(l => l < 1e-3), 'optical depth 0': share((l, x) => x === 0), 'depth under .001': share((l, x) => x < .001),
  'points': share((l, x, b) => b & 1), 'nearby galaxy': share((l, x, b) => b & 2), 'foreground star': share((l, x, b) => b & 4), 'sharp field source': share((l, x, b, n) => n > 0), 'nothing sharp': share((l, x, b, n) => !b && !n), 'nothing at all': share((l, x, b, n) => l === 0 && x === 0 && !b && !n) }
const m = out.moving.slice(20), mean = k => m.reduce((a, r) => a + r[k], 0) / m.length
out.summary = { 'whole march, samples per ray': +(out.whole.samples / out.rays).toFixed(1), 'spans per ray': +(out.whole.spans / out.rays).toFixed(1), 'step caps': out.whole.stepCaps }
if (m.length) Object.assign(out.summary, { 'moving frame, samples in whole marches': +(mean(0) / out.whole.samples).toFixed(3), least: +(Math.min(...m.map(r => r[0])) / out.whole.samples).toFixed(3), most: +(Math.max(...m.map(r => r[0])) / out.whole.samples).toFixed(3), 'pages made in 70 frames': m.at(-1)[2] - out.moving[19][2], 'points a page': [...new Set(m.map(r => r[3]))], 'frames a page': [...new Set(m.map(r => r[4]))], 'edge fills': m.at(-1)[5] - out.moving[19][5], 'frames on pages': mean(6) })
log(args.view, 'tiles', out.tiles); log(args.view, 'steps', out.summary); return out
