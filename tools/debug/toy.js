// A small picture with faults planted, for self-test.mjs: a hole in the ground pass, a number that is none in the haze pass, a glow drawn at half size.
const W = 160, H = 96, code = `
struct Lamp { colour: vec3f, power: f32, at: vec2f }
struct Obs { size: vec2f, hole: vec2f }
@group(0) @binding(0) var<uniform> obs: Obs;
@group(0) @binding(1) var<storage, read> lamps: array<Lamp>;
@group(0) @binding(2) var ground: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var seen: texture_2d<f32>;
@group(0) @binding(4) var glow: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var<storage, read_write> sums: array<vec4f>;
fn height(p: vec2f) -> f32 { let d = distance(p, obs.hole); if (d < 5.) { return 0.; } return 1. + .1*sin(p.x); }
@compute @workgroup_size(8, 8) fn land(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2f(id.xy); var light = vec3f(0);
  for (var i = 0u; i < arrayLength(&lamps); i++) { let l = lamps[i]; light += l.colour*l.power/(1. + .001*distance(p, l.at)); }
  let h = height(p); light *= h;
  textureStore(ground, id.xy, vec4f(light, 1));
}
@compute @workgroup_size(8, 8) fn haze(@builtin(global_invocation_id) id: vec3u) {
  let c = textureLoad(seen, id.xy, 0); let far = 90. - f32(id.x); var out = c.rgb;
  if (id.y == 20u && id.x > 100u) { out *= sqrt(far); }
  sums[id.y*u32(obs.size.x) + id.x] = vec4f(out, 1);
  if (all(id.xy%2u == vec2u(0))) { textureStore(glow, id.xy/2u, c*.2); }
}`, show = `
@group(0) @binding(0) var<storage, read> sums: array<vec4f>; @group(0) @binding(1) var glow: texture_2d<f32>; @group(0) @binding(2) var s: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(vec2u(i<<1u, i)&vec2u(2))*2. - 1., 0, 1); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { let c = sums[u32(p.y)*${W}u + u32(p.x)]; let g = textureSampleLevel(glow, s, p.xy/vec2f(${W}, ${H}), 0.); return vec4f(c.rgb*.3 + g.rgb, 1); }`
const device = await (await navigator.gpu.requestAdapter()).requestDevice(), canvas = document.getElementById('toy').getContext('webgpu'); canvas.configure({ device, format: 'rgba8unorm' })
const m = device.createShaderModule({ label: 'toy', code }), mode = { texture: {}, storage: { access: 'write-only', format: 'rgba16float' } }, C = GPUShaderStage.COMPUTE
const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { hasDynamicOffset: true } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, storageTexture: mode.storage }, { binding: 3, visibility: C, texture: {} }, { binding: 4, visibility: C, storageTexture: mode.storage }, { binding: 5, visibility: C, buffer: { type: 'storage' } }] }), layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] })
const buffer = (label, data, usage) => { const b = device.createBuffer({ label, size: data.byteLength ?? data, usage: usage | GPUBufferUsage.COPY_DST }); if (data.byteLength) device.queue.writeBuffer(b, 0, data); return b }, texture = (label, w, h) => device.createTexture({ label, size: [w, h], format: 'rgba16float', usage: 12 })
const obs = buffer('toy obs', new Float32Array([...Array(64).fill(0), W, H, 60, 40]), GPUBufferUsage.UNIFORM), lamps = buffer('toy lamps', new Float32Array([1, .8, .6, 2, 10, 10, 0, 0, .1, .2, .9, 1, 90, 50, 0, 0]), GPUBufferUsage.STORAGE), sums = buffer('toy sums', 16 * W * H, GPUBufferUsage.STORAGE), ground = texture('toy ground', W, H), spare = texture('toy spare', W, H), spare2 = texture('toy spare 2', W / 2, H / 2), glow = texture('toy glow', W / 2, H / 2)
const bg = (g, s, l) => device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: obs, size: 16 } }, { binding: 1, resource: { buffer: lamps } }, { binding: 2, resource: g.createView() }, { binding: 3, resource: s.createView() }, { binding: 4, resource: l.createView() }, { binding: 5, resource: { buffer: sums } }] })
const land = device.createComputePipeline({ layout, compute: { module: m, entryPoint: 'land' } }), haze = await device.createComputePipelineAsync({ layout, compute: { module: m, entryPoint: 'haze' } }), a = bg(ground, spare, spare2), b = bg(spare, ground, glow)
const sm = device.createShaderModule({ label: 'toy show', code: show }), last = device.createRenderPipeline({ layout: 'auto', vertex: { module: sm }, fragment: { module: sm, targets: [{ format: 'rgba8unorm' }] } }), lbg = device.createBindGroup({ layout: last.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: sums } }, { binding: 1, resource: glow.createView() }, { binding: 2, resource: device.createSampler({ magFilter: 'linear' }) }] })
globalThis.toy = async () => {
  const e = device.createCommandEncoder(), p = e.beginComputePass({ label: 'toy pass' }); p.setPipeline(land); p.setBindGroup(0, a, [256]); p.dispatchWorkgroups(W / 8, H / 8); p.setPipeline(haze); p.setBindGroup(0, b, [256]); p.dispatchWorkgroups(W / 8, H / 8); p.end()
  const r = e.beginRenderPass({ label: 'toy screen', colorAttachments: [{ view: canvas.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); r.setPipeline(last); r.setBindGroup(0, lbg); r.draw(3); r.end(); device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone()
}
device.addEventListener('uncapturederror', e => console.error(e.error.message)); globalThis.ready = true
