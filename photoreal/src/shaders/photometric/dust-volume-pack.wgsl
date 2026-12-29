// #import ./dust-volume-frames.wgsl
// #import ./dust-volume-jitter.wgsl

// One pass of rays into the ring the reconstructions gather from: 12 bytes
// a ray (20 when it is parted into near and far) instead of 32. Light is
// stored as the square root of its value at the display gain: 16 bits then
// hold twelve decades to 0.1 %. frame.info.z takes the gain out again. A
// parted ray's far light keeps the dimming of its near part.
struct DvAcc { jit: vec4f, cfg: vec4f, cut: vec4f }
@group(0) @binding(1) var ray_t: texture_2d<f32>;
@group(0) @binding(2) var ray_d: texture_2d<f32>;
@group(0) @binding(3) var ring_t: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var ring_p: texture_storage_2d<r32uint, write>;
@group(0) @binding(5) var ring_n: texture_storage_2d<rgba16float, write>;
@group(0) @binding(26) var<uniform> u_acc: DvAcc;
@group(0) @binding(31) var<uniform> u_blue: array<vec4<u32>, 512>;
fn stored(tau: f32, light: vec3f) -> vec4f { return vec4f(min(tau, 65000.0), min(sqrt(max(light, vec3f(0.0))), vec3f(65000.0))); }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  if (any(g.xy >= textureDimensions(ray_t))) { return; }
  let t = textureLoad(ray_t, g.xy, 0);
  let light = t.yzw * u.fine.x;
  if (u_acc.cut.x > 0.0) {
    let d = textureLoad(ray_d, g.xy, 0);
    let near = vec3f(log12(floor(d.y / 4096.0), -20.0), log12(d.y % 4096.0, -20.0), log12(floor(d.z / 4096.0), -20.0));
    let tau = min(d.x, t.x);
    textureStore(ring_t, g.xy, stored(t.x - tau, light - near));
    textureStore(ring_n, g.xy, stored(tau, min(near, light)));
  } else {
    textureStore(ring_t, g.xy, stored(t.x, light));
  }
  let q = vec2u(dv_jitter(g.xy).yz * 4096.0);
  textureStore(ring_p, g.xy, vec4u(4096u * q.x + q.y));
}
