// Sunlight gathered and spread by the ripples, as it lies on the bed of a river (src/makers/ground/rivers/src/draw.rs, Net): one ray goes through each point of a grid of the surface to the bed below it, and what lands is counted. Mean 1.
// Before it stand the skin's own text (stream.wgsl), its noise and its readers (stream-read.wgsl), whose stream_net reads what it leaves.
struct NetAsk { at: vec2f, dx: f32, eta: f32, sun: vec4f }   // low corner of the grid, m; its step, m; index of the water; the way to the sun on the place's axes
@group(0) @binding(0) var<uniform> net: NetAsk;
@group(0) @binding(1) var t_waves: texture_2d_array<f32>;
@group(0) @binding(2) var s_tile: sampler;
@group(0) @binding(3) var<uniform> tab: array<vec4f, 400>;
@group(0) @binding(4) var<storage, read_write> fell: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> high: array<f32>;   // of the surface at each point, m
@group(0) @binding(5) var net_out: texture_storage_2d_array<rgba16float, write>;
const NET = 1300u;
const NET_ONE = 65536.0;
fn net_bent(m: vec3f) -> vec2f { let r = refract(-net.sun.xyz, m, 1.0 / net.eta); return select(vec2f(1e9), r.xy / -r.z, r.z <= -0.1); }
@compute @workgroup_size(64) fn net_clear(@builtin(global_invocation_id) id: vec3u) { if (id.x < NET * NET) { atomicStore(&fell[id.x], 0u); } }
@compute @workgroup_size(8, 8) fn net_high(@builtin(global_invocation_id) id: vec3u) { if (id.x < NET && id.y < NET) { high[id.y * NET + id.x] = stream_look(net.at + vec2f(id.xy) * net.dx, net.dx).high; } }
@compute @workgroup_size(8, 8) fn net_cast(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < 1u || id.y < 1u || id.x >= NET - 1u || id.y >= NET - 1u) { return; }
  let x = net.at + vec2f(id.xy) * net.dx;
  let deep = min(stream_current(x).open, 3.0);
  if (deep <= 0.0) { atomicAdd(&fell[id.y * NET + id.x], u32(NET_ONE)); return; }
  let k = id.y * NET + id.x;
  let bent = net_bent(normalize(vec3f((vec2f(high[k - 1u], high[k - NET]) - vec2f(high[k + 1u], high[k + NET])) / (2.0 * net.dx) - stream_tilt(), 1.0)));
  if (bent.x > 1e8) { return; }
  let u = vec2f(id.xy) + deep * (bent - net_bent(vec3f(0.0, 0.0, 1.0))) / net.dx;
  if (u.x < 0.0 || u.y < 0.0 || u.x >= f32(NET) - 1.0 || u.y >= f32(NET) - 1.0) { return; }
  let c = floor(u); let e = u - c; let p = vec2u(c); let o = p.y * NET + p.x;
  atomicAdd(&fell[o], u32((1.0 - e.x) * (1.0 - e.y) * NET_ONE + 0.5)); atomicAdd(&fell[o + 1u], u32(e.x * (1.0 - e.y) * NET_ONE + 0.5));
  atomicAdd(&fell[o + NET], u32((1.0 - e.x) * e.y * NET_ONE + 0.5)); atomicAdd(&fell[o + NET + 1u], u32(e.x * e.y * NET_ONE + 0.5));
}
// The star is a disc, so the net is never sharper than its image: twice a mean of the nine about a point, which is once a mean of the twenty-five.
fn net_soft(p: vec2i) -> f32 {
  var way = array<f32, 5>(0.0625, 0.25, 0.375, 0.25, 0.0625); var o = 0.0;
  for (var j = 0; j < 5; j++) { for (var i = 0; i < 5; i++) { let q = clamp(p + vec2i(i, j) - 2, vec2i(0), vec2i(i32(NET) - 1)); o += way[i] * way[j] * f32(atomicLoad(&fell[u32(q.y) * NET + u32(q.x)])); } }
  return o / NET_ONE;
}
// Four points of the grid stand in one texel, and two by two squares of 512 hold them all.
@compute @workgroup_size(8, 8) fn net_keep(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= NET / 2u || id.y >= NET / 2u) { return; }
  let p = vec2i(id.xy) * 2;
  textureStore(net_out, vec2u(id.xy % 512u), id.y / 512u * 2u + id.x / 512u, vec4f(net_soft(p), net_soft(p + vec2i(1, 0)), net_soft(p + vec2i(0, 1)), net_soft(p + vec2i(1, 1))));
}
