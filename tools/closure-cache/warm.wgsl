// Cost probe: the cheapest read of KN cached segments that still writes what the raster needs.
// 8-byte record (rgba16f, hardware bilinear) plus a depth, one depth correction per segment.
struct Cam { r0: vec4f, r1: vec4f, r2: vec4f, eye: vec4f }
struct P { now: Cam, old: Cam, radii: array<vec4f, 4>, k_ext: vec4f, cfg: vec4u, lim: vec4f, plane: vec4f }
@group(0) @binding(0) var<uniform> u: P;
@group(0) @binding(1) var seg: texture_2d_array<f32>;
@group(0) @binding(2) var dist: texture_2d_array<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_t: texture_storage_2d<rgba32float, write>;
override KN: u32 = 8;
fn uv(p: vec3f) -> vec2f {
  let q = p - u.old.eye.xyz;
  return vec2f(u.old.r0.w, u.old.r1.w) + u.old.r2.w * vec2f(dot(q, u.old.r0.xyz), dot(q, u.old.r1.xyz)) / max(u.old.eye.w - dot(q, u.old.r2.xyz), 1e-9);
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(out_t);
  if (any(id.xy >= dims)) { return; }
  let a = (2.0 * vec2f(id.xy) + 1.0 - vec2f(u.now.r0.w, u.now.r1.w)) / u.now.r2.w;
  let sh = u.now.r0.xyz * a.x + u.now.r1.xyz * a.y;
  let o = u.now.eye.xyz + sh * u.now.eye.w; let d = sh - u.now.r2.xyz; let dl = length(d);
  let inv = 0.5 / vec2f(dims);
  let sd = vec2f(textureDimensions(dist).xy);
  let ia = 1.0 / dot(d, d); let b = dot(o, d); let c = b * b - dot(d, d) * dot(o, o);
  let po = dot(u.plane.xyz, o); let pd = 1.0 / dot(u.plane.xyz, d);
  let G = 16u / KN;
  var E = vec3f(0.0); var tau = 0.0;
  var s0 = u.lim.x;
  var ka = vec4f(0.0); var kb = vec4f(0.0);
  for (var k = 0u; k < KN; k++) {
    let j = (k + 1u) * G - 1u;
    let R = select(1e6, u.radii[j / 4u][j % 4u], j < 15u);
    let s1 = min(u.lim.y, max(s0, select((sqrt(max(c + R * R / ia, 0.0)) - b) * ia, (R - po) * pd, u.plane.w > 0.5)));
    var s = 0.5 * (s0 + s1);
    let r = textureLoad(dist, vec2u(clamp(uv(o + d * s) * inv, vec2f(0.0), vec2f(0.9999)) * sd), k, 0).x;
    s = clamp(select(r, s, r > 1e29), s0, s1);
    let h = uv(o + d * s) * inv;
    let v = textureSampleLevel(seg, smp, h, k, 0.0);
    E += exp(-u.k_ext.xyz * tau) * v.xyz;
    tau += v.w;
    if (k < 4u) { ka[k] = select(ka[k], s, v.w > 0.0); } else { kb[k & 3u] = select(kb[k & 3u], s, v.w > 0.0); }
    s0 = s1;
  }
  textureStore(out_a, id.xy, ka); textureStore(out_b, id.xy, kb);
  textureStore(out_t, id.xy, vec4f(tau, E * u.k_ext.w / (dl * dl * dl)));
}
