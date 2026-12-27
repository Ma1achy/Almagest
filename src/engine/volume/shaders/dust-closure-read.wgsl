// Draw the half-resolution dust planes for this frame's camera from a page.
// #import ./dust-depths.wgsl
// #import ./dust-closure.wgsl
@group(0) @binding(0) var<uniform> cl: ClosureU;
@group(0) @binding(1) var t_seg: texture_2d_array<f32>;
@group(0) @binding(2) var t_dist: texture_2d_array<f32>;
@group(0) @binding(3) var s_seg: sampler;
@group(0) @binding(7) var t_near: texture_2d<f32>;   // light and optical depth marched this frame, inside a galaxy
@group(0) @binding(8) var t_near_d: texture_2d<f32>; // x its depth
// The page shown before, drawn for this frame, while the new one fades in.
@group(0) @binding(9) var t_old_a: texture_2d<f32>;
@group(0) @binding(10) var t_old_b: texture_2d<f32>;
@group(0) @binding(11) var t_old_t: texture_2d<f32>;
@group(0) @binding(4) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_t: texture_storage_2d<rgba32float, write>;

// Catmull-Rom from nine bilinear reads, held to the range of the four nearest
// texels: a plain bilinear read blurs compact clusters, and an unheld cubic rings around them.
fn fetch(h: vec2f, k: u32, size: vec2f) -> vec4f {
  if (cl.lim.z > 0.0) {
    // Where a point or two is grain: four reads half a texel off centre are the moving frame's 3 x 3 tent.
    // Dust is averaged as transmittance: the mean depth would darken the rim of a lane.
    let uv = (h + 0.5) / size; let e = 0.5 / size;
    let kv = max((cl.k_ext.x + cl.k_ext.y + cl.k_ext.z) / 3.0, 1e-12); // as the page stores it (cl_mean)
    var m = vec4f(0.0);
    for (var i = 0u; i < 4u; i++) {
      let x = textureSampleLevel(t_seg, s_seg, uv + e * (2.0 * vec2f(f32(i & 1u), f32(i >> 1u)) - 1.0), k, 0.0);
      m += 0.25 * vec4f(x.xyz, exp(-kv * x.w));
    }
    return vec4f(m.xyz, max(0.0, -log(max(m.w, 1e-30)) / kv));
  }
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

// Depth of the content at texel h; through the tent, the mean of the four nearest, or one-point depths scatter the light.
fn depth(h: vec2f, k: u32, top: vec2i) -> f32 {
  if (cl.lim.z <= 0.0) { return textureLoad(t_dist, clamp(vec2i(round(h)), vec2i(0), top), k, 0).x; }
  let b = vec2i(floor(h)); var m = vec2f(0.0);
  for (var i = 0; i < 4; i++) {
    let r = textureLoad(t_dist, clamp(b + vec2i(i & 1, i >> 1u), vec2i(0), top), k, 0).x;
    if (r < 1e29) { m += vec2f(r, 1.0); }
  }
  return select(1e30, m.x / max(m.y, 1.0), m.y > 0.0);
}

// Ray parameter of what a page texel holds at depth r, for this frame's ray.
fn cl_param(q: vec2i, r: f32, o: vec3f, d: vec3f) -> f32 {
  let a = cl_ray(cl.page, vec2f(q));
  return dot(a.o + a.d * r - o, d) / dot(d, d);
}
// A galaxy far behind or in front of the page's middle lies off the first guess by more than its own size: look along the
// ray's track through the page, from the guess to the segment's end, for a texel whose content lies where it was looked for.
const CL_SEEK: f32 = 48.0;
fn cl_seek(o: vec3f, d: vec3f, k: u32, from_s: f32, to_s: f32, top: vec2i) -> f32 {
  let h0 = cl_project(o + d * from_s); let h1 = cl_project(o + d * to_s);
  let n = min(ceil(length(h1 - h0)), CL_SEEK);
  for (var i = 1.0; i <= n; i += 1.0) {
    let h = mix(h0, h1, i / n);
    let q = vec2i(round(h));
    if (any(q < vec2i(0)) || any(q > top)) { break; }
    let r = textureLoad(t_dist, q, k, 0).x;
    if (r > 1e29) { continue; }
    let s = cl_param(q, r, o, d);
    if (length(cl_project(o + d * s) - h) <= 1.0) { return s; }
  }
  return 1e30;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(out_t);
  if (any(id.xy >= dims)) { return; }
  let ray = cl_ray(cl.now, vec2f(id.xy));
  let o = ray.o; let d = ray.d; let dl2 = dot(d, d);
  let size = vec2f(textureDimensions(t_seg));
  let old = cl.jitter[0].w; // weight of the page shown before; below 0: this pass draws that page
  if (!cl_covered(o, d)) {
    if (old < 0.0) { textureStore(out_t, id.xy, vec4f(-1.0)); }
    return;
  }
  var E = vec3f(0.0);
  var tr = vec3f(1.0);
  var s0 = cl_cut(o, d, 0u);
  // First guess of a depth outside: the outer segments run far past the content, so stay near their joins. Where the
  // page is empty the guess stands, and a far one would read some other part of the galaxy.
  let lo = cl_cut(o, d, 1u) - 0.2; let hi = cl_cut(o, d, CL_K - 1u) + 0.2;
  if (cl.cuts.w > 0.0) {
    // One point a ray, through the 3 x 3 tent every moving frame is drawn through (dust-volume-spatial.wgsl).
    var c = vec4f(0.0); var m = vec2f(0.0);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let q = clamp(vec2i(id.xy) + vec2i(i, j), vec2i(0), vec2i(dims) - 1);
      let w = f32(2 - abs(i)) * f32(2 - abs(j)) / 16.0;
      let x = textureLoad(t_near, q, 0); let r = textureLoad(t_near_d, q, 0).x;
      c += w * x;
      if (r < 1e29) { m += w * x.w * vec2f(r, 1.0); }
    } }
    E = c.xyz * cl.lim.w; tr = exp(-cl.k_ext.xyz * c.w);
    let r = select(0.5 * s0, m.x / max(m.y, 1e-30), m.y > 0.0);
    cl_tau[0] = c.w; cl_pos[0] = min(r, s0); cl_wid[0] = max(min(cl_pos[0], s0 - cl_pos[0]), 0.0);
  }
  for (var k = 0u; k < CL_K; k++) {
    let s1 = max(cl_cut(o, d, k + 1u), s0);
    var s = select(0.5 * (max(s0, lo) + min(s1, hi)), 2.0 * s0 * s1 / max(s0 + s1, 1e-9), cl.cuts.w > 0.0);
    var h = cl_project(o + d * s);
    for (var it = 0; it < 2; it++) {
      let q = clamp(vec2i(round(h)), vec2i(0), vec2i(size) - 1);
      let r = depth(h, k, vec2i(size) - 1);
      if (r > 1e29) {
        if (cl.cuts.w > 0.0 || (k > 0u && k < CL_K - 1u)) { break; }
        let far = cl_seek(o, d, k, s, select(s1, s0, k == 0u), vec2i(size) - 1);
        if (far > 1e29) { break; }
        s = clamp(far, s0, s1);
      } else {
        s = clamp(cl_param(q, r, o, d), s0, s1);
      }
      h = cl_project(o + d * s);
    }
    let c = fetch(h, k, size);
    E += tr * c.xyz;
    tr *= exp(-cl.k_ext.xyz * c.w);
    cl_tau[k + 1u] = c.w; cl_pos[k + 1u] = s; cl_wid[k + 1u] = max(min(s - s0, s1 - s), 0.0);
    s0 = s1;
  }
  let K = cl_knots();
  var a = vec4f(K[0], K[1], K[2], K[3]);
  var b = vec4f(K[4], K[5], K[6], K[7]);
  var t = vec4f(cl_tau[0] + cl_tau[1] + cl_tau[2] + cl_tau[3] + cl_tau[4], E * cl.k_ext.w / (cl.lim.w * dl2 * sqrt(dl2)));
  if (old > 0.0) {
    let q = textureLoad(t_old_t, id.xy, 0);
    if (q.x >= 0.0) {
      if (q.x > 0.0) {
        let w = select(1.0, old, t.x > 0.0); // no dust, no depths to mix
        a = mix(a, textureLoad(t_old_a, id.xy, 0), w); b = mix(b, textureLoad(t_old_b, id.xy, 0), w);
      }
      t = mix(t, q, old);
    }
  }
  textureStore(out_a, id.xy, a);
  textureStore(out_b, id.xy, b);
  textureStore(out_t, id.xy, t);
}
