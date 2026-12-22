// Draw the half-resolution dust planes for this frame's camera from a page.
// #import ./dust-closure.wgsl
@group(0) @binding(0) var<uniform> cl: ClosureU;
@group(0) @binding(1) var t_seg: texture_2d_array<f32>;
@group(0) @binding(2) var t_dist: texture_2d_array<f32>;
@group(0) @binding(3) var s_seg: sampler;
@group(0) @binding(4) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_t: texture_storage_2d<rgba32float, write>;

// Catmull-Rom from nine bilinear reads, held to the range of the four nearest
// texels: a plain bilinear read blurs compact clusters, and an unheld cubic rings around them.
fn fetch(h: vec2f, k: u32, size: vec2f) -> vec4f {
  let b = floor(h); let f = h - b; let i = vec2i(b); let top = vec2i(size) - 1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let m = w1 + w2;
  let p0 = (b - 0.5) / size; let p1 = (b + 0.5 + w2 / m) / size; let p2 = (b + 2.5) / size;
  var s = m.x * m.y * textureSampleLevel(t_seg, s_seg, p1, k, 0.0)
    + w0.x * m.y * textureSampleLevel(t_seg, s_seg, vec2f(p0.x, p1.y), k, 0.0) + w3.x * m.y * textureSampleLevel(t_seg, s_seg, vec2f(p2.x, p1.y), k, 0.0)
    + m.x * w0.y * textureSampleLevel(t_seg, s_seg, vec2f(p1.x, p0.y), k, 0.0) + m.x * w3.y * textureSampleLevel(t_seg, s_seg, vec2f(p1.x, p2.y), k, 0.0)
    + w0.x * w0.y * textureSampleLevel(t_seg, s_seg, p0, k, 0.0) + w3.x * w0.y * textureSampleLevel(t_seg, s_seg, vec2f(p2.x, p0.y), k, 0.0)
    + w0.x * w3.y * textureSampleLevel(t_seg, s_seg, vec2f(p0.x, p2.y), k, 0.0) + w3.x * w3.y * textureSampleLevel(t_seg, s_seg, p2, k, 0.0);
  let c0 = textureLoad(t_seg, clamp(i, vec2i(0), top), k, 0); let c1 = textureLoad(t_seg, clamp(i + vec2i(1, 0), vec2i(0), top), k, 0);
  let c2 = textureLoad(t_seg, clamp(i + vec2i(0, 1), vec2i(0), top), k, 0); let c3 = textureLoad(t_seg, clamp(i + 1, vec2i(0), top), k, 0);
  return clamp(s, min(min(c0, c1), min(c2, c3)), max(max(c0, c1), max(c2, c3)));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(out_t);
  if (any(id.xy >= dims)) { return; }
  let ray = cl_ray(cl.now, vec2f(id.xy));
  let o = ray.o; let d = ray.d; let dl2 = dot(d, d);
  let size = vec2f(textureDimensions(t_seg));
  if (!cl_covered(o, d, size)) { return; }
  var E = vec3f(0.0);
  var tr = vec3f(1.0);
  var s0 = cl.lim.x;
  for (var k = 0u; k < CL_K; k++) {
    let s1 = max(cl_cut(o, d, k + 1u), s0);
    var s = 0.5 * (s0 + s1);
    var h = cl_project(o + d * s);
    for (var it = 0; it < 2; it++) {
      let q = clamp(vec2i(round(h)), vec2i(0), vec2i(size) - 1);
      let r = textureLoad(t_dist, q, k, 0).x;
      if (r > 1e29) { break; }
      let a = cl_ray(cl.page, vec2f(q));
      s = clamp(dot(a.o + a.d * r - o, d) / dl2, s0, s1);
      h = cl_project(o + d * s);
    }
    let c = fetch(h, k, size);
    E += tr * c.xyz;
    tr *= exp(-cl.k_ext.xyz * c.w);
    cl_tau[k] = c.w; cl_pos[k] = s; cl_wid[k] = max(min(s - s0, s1 - s), 0.0);
    s0 = s1;
  }
  let K = cl_knots();
  textureStore(out_a, id.xy, vec4f(K[0], K[1], K[2], K[3]));
  textureStore(out_b, id.xy, vec4f(K[4], K[5], K[6], K[7]));
  textureStore(out_t, id.xy, vec4f(cl_tau[0] + cl_tau[1] + cl_tau[2] + cl_tau[3], E * cl.k_ext.w / (cl.lim.w * dl2 * sqrt(dl2))));
}
