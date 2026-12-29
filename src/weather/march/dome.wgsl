// Follows march.wgsl. The whole sky over the sea under the eye, as sky.rs of the old sea keeps it: bearing by the root of the elevation, light for one unit of star in the
// picture's channels, and the share of the star's light that passes the cloud. Water reads it blurred by its own roughness (`blur`), and the same map throws the cloud's shadow.
struct Dome { to: array<vec4f, 10>, eye: vec4f, at: vec4u }      // shares of each band in a channel; height of the eye, km, rows; first column and row, columns, rows
@group(0) @binding(7) var<uniform> dome: Dome;
@group(0) @binding(8) var sky_out: texture_storage_2d<rgba16float, write>;
fn dome_three(x: Bands) -> vec3f {
  return x.a.x * dome.to[0].xyz + x.a.y * dome.to[1].xyz + x.a.z * dome.to[2].xyz + x.a.w * dome.to[3].xyz + x.b.x * dome.to[4].xyz
    + x.b.y * dome.to[5].xyz + x.b.z * dome.to[6].xyz + x.b.w * dome.to[7].xyz + x.c.x * dome.to[8].xyz + x.c.y * dome.to[9].xyz;
}
@compute @workgroup_size(4, 4) fn over(@builtin(global_invocation_id) g: vec3u) {
  let at = g.xy + dome.at.xy; if (any(at >= dome.at.zw)) { return; } let q = (vec2f(at) + 0.5) / vec2f(dome.at.zw);
  // fine near the horizon; the lowest rays are held just over it
  let el = max(q.y * q.y * 0.5 * PI, 0.0045); let a = 2.0 * PI * q.x; let d = vec3f(cos(el) * cos(a), cos(el) * sin(a), sin(el));
  let jit = f32(hash(i32(at.x), i32(at.y), 77, 5u) & 0xffffu) / 65536.0;
  let r = ray(vec3f(0.0, 0.0, dome.eye.x), d, PI * max(sqrt(el / (0.5 * PI)), 0.05) / dome.eye.y, jit); let c = exp(-r.cloud);
  textureStore(sky_out, at, vec4f(dome_three(r.light), c));
}
