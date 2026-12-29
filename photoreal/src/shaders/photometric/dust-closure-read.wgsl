// Compose this frame's half-resolution dust planes from the galaxies' pages, front to back.
// #import ./dust-knots.wgsl
// #import ./dust-closure.wgsl
struct ClosureFrame {
  r0: vec4f, r1: vec4f, r2: vec4f, // this frame's camera, as in ClosureCam
  k_ext: vec4f,                    // w = source area (flux_cfg.y)
  pages: vec4u,                    // x how many
  mix: vec4f,                      // x share of the still samples' mean, y light scale of the store, z this camera's axial shift
}
@group(0) @binding(0) var<uniform> fr: ClosureFrame;
@group(0) @binding(7) var<storage, read> recs: array<ClosurePage>; // by galaxy, nearest first; the page before follows the one shown
@group(0) @binding(1) var t_seg: texture_2d_array<f32>;
@group(0) @binding(2) var t_dist: texture_2d_array<u32>;
@group(0) @binding(3) var s_seg: sampler;
// The mean of a held camera's own samples so far.
@group(0) @binding(9) var t_still_a: texture_2d<f32>;
@group(0) @binding(10) var t_still_b: texture_2d<f32>;
@group(0) @binding(11) var t_still_t: texture_2d<f32>;
@group(0) @binding(4) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_t: texture_storage_2d<rgba32float, write>;

fn layer(k: u32) -> i32 { return i32(pg.block.z) + i32(k); }
fn seg(h: vec2f, k: u32) -> vec4f { return textureSampleLevel(t_seg, s_seg, (h + pg.block.xy) / vec2f(textureDimensions(t_seg)), layer(k), 0.0); }
fn seg_at(q: vec2i, k: u32) -> vec4f { return textureLoad(t_seg, clamp(q, vec2i(0), vec2i(pg.size.xy) - 1) + vec2i(pg.block.xy), layer(k), 0); }
fn lie_at(q: vec2i, k: u32) -> vec3f { return cl_unpack(textureLoad(t_dist, clamp(q, vec2i(0), vec2i(pg.size.xy) - 1) + vec2i(pg.block.xy), layer(k), 0).x); }

// Catmull-Rom from nine bilinear reads, held to the range of the four nearest
// texels: a plain bilinear read blurs compact clusters, and an unheld cubic rings around them.
fn fetch(at: vec2f, k: u32) -> vec4f {
  let h = cl_inside(at);
  if (pg.lim.z > 0.0) {
    // Where a point or two is grain: four reads half a texel off centre are the moving frame's 3 x 3 tent.
    // Dust is averaged as transmittance: the mean depth would darken the rim of a lane.
    let kv = max((fr.k_ext.x + fr.k_ext.y + fr.k_ext.z) / 3.0, 1e-12); // as the page stores it (cl_mean)
    var m = vec4f(0.0);
    for (var i = 0u; i < 4u; i++) {
      let x = seg(h + vec2f(f32(i & 1u), f32(i >> 1u)), k);
      m += 0.25 * vec4f(x.xyz, exp(-kv * x.w));
    }
    return vec4f(m.xyz, max(0.0, -log(max(m.w, 1e-30)) / kv));
  }
  let b = floor(h); let f = h - b; let i = vec2i(b);
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let m = w1 + w2;
  let p0 = b - 0.5; let p1 = b + 0.5 + w2 / m; let p2 = b + 2.5;
  var s = m.x * m.y * seg(p1, k)
    + w0.x * m.y * seg(vec2f(p0.x, p1.y), k) + w3.x * m.y * seg(vec2f(p2.x, p1.y), k)
    + m.x * w0.y * seg(vec2f(p1.x, p0.y), k) + m.x * w3.y * seg(vec2f(p1.x, p2.y), k)
    + w0.x * w0.y * seg(p0, k) + w3.x * w0.y * seg(vec2f(p2.x, p0.y), k)
    + w0.x * w3.y * seg(vec2f(p0.x, p2.y), k) + w3.x * w3.y * seg(p2, k);
  let c0 = seg_at(i, k); let c1 = seg_at(i + vec2i(1, 0), k); let c2 = seg_at(i + vec2i(0, 1), k); let c3 = seg_at(i + 1, k);
  return clamp(s, min(min(c0, c1), min(c2, c3)), max(max(c0, c1), max(c2, c3)));
}

// Where the content at texel h lies (cl_unpack); through the tent, the mean of the four nearest, or one-point depths scatter the light.
fn depth(at: vec2f, k: u32) -> vec3f {
  let h = cl_inside(at);
  if (pg.lim.z <= 0.0) { return lie_at(vec2i(round(h)), k); }
  let b = vec2i(floor(h)); var m = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let r = lie_at(b + vec2i(i & 1, i >> 1u), k);
    if (r.x < 1e29) { m += vec4f(r, 1.0); }
  }
  return select(vec3f(CL_NONE, 0.0, 0.0), m.xyz / max(m.w, 1.0), m.w > 0.0);
}

// Ray parameter of what a page texel holds at depth r, for this frame's ray.
fn cl_param(q: vec2i, r: f32, o: vec3f, d: vec3f) -> f32 {
  let a = cl_ray(pg.cam, vec2f(q));
  return dot(a.o + a.d * r - o, d) / dot(d, d);
}
// A galaxy far behind or in front of the page's middle lies off the first guess by more than its own size: look along the
// ray's track through the page, from the guess to the segment's end, for a texel whose content lies where it was looked for.
const CL_SEEK: f32 = 48.0;
fn cl_seek(o: vec3f, d: vec3f, k: u32, from_s: f32, to_s: f32) -> f32 {
  let h0 = cl_project(o + d * from_s); let h1 = cl_project(o + d * to_s);
  let n = min(ceil(length(h1 - h0)), CL_SEEK);
  for (var i = 1.0; i <= n; i += 1.0) {
    let h = mix(h0, h1, i / n);
    let q = vec2i(round(h));
    if (any(q < vec2i(0)) || any(q >= vec2i(pg.size.xy))) { break; }
    let r = lie_at(q, k).x;
    if (r > 1e29) { continue; }
    let s = cl_param(q, r, o, d);
    if (length(cl_project(o + d * s) - h) <= 1.0) { return s; }
  }
  return 1e30;
}

// The segments of a page on one ray: light and depth, and where each lies.
struct Segs { E: array<vec4f, 4>, at: array<vec2f, 4> }
fn segments(o: vec3f, d: vec3f) -> Segs {
  var got_all: Segs;
  let n = u32(pg.cuts.w);
  var s0 = max(cl_cut(o, d, 0u), 1e-3 - pg.now_at.w); // nothing behind the eye
  // First guess of a depth: the outer segments run far past the content, so stay near their joins. Where the
  // page is empty the guess stands, and a far one would read some other part of the galaxy.
  var lo = pg.size.z; var hi = pg.size.z;
  if (n > 1u) { lo = cl_cut(o, d, 1u) - 0.2; hi = cl_cut(o, d, n - 1u) + 0.2; }
  for (var k = 0u; k < n; k++) {
    let s1 = max(cl_cut(o, d, k + 1u), s0);
    var s = clamp(0.5 * (max(s0, lo) + min(s1, hi)), s0, s1);
    var h = cl_project(o + d * s);
    var dust = vec2f(0.0);
    for (var it = 0; it < 2; it++) {
      let lie = depth(h, k);
      let r = lie.x; dust = lie.yz;
      if (r > 1e29) {
        if (k > 0u && k < n - 1u) { break; }
        let far = cl_seek(o, d, k, s, select(s1, s0, k == 0u));
        if (far > 1e29) { break; }
        s = clamp(far, s0, s1);
      } else {
        s = clamp(cl_param(clamp(vec2i(round(h)), vec2i(0), vec2i(pg.size.xy) - 1), r, o, d), s0, s1);
      }
      h = cl_project(o + d * s);
    }
    got_all.E[k] = fetch(h, k);
    // The dust as an even slab about its middle, within the segment.
    let near = clamp(s + dust.x - 1.7320508 * dust.y, s0, s1); let far = clamp(s + dust.x + 1.7320508 * dust.y, s0, s1);
    got_all.at[k] = vec2f(0.5 * (near + far) + (pg.now_at.w - fr.mix.z), max(0.5 * (far - near), 0.0));
    s0 = s1;
  }
  return got_all;
}

// Dust met so far, front to back, for the light of stars in it: optical depth, middle and half-width of each piece.
const CL_N: u32 = 24u;
var<private> cl_tau: array<vec3f, 24>;
var<private> cl_n = 0u;
// Depths at the knots of optical depth (dv_knot).
fn cl_knots() -> array<f32, 8> {
  var K: array<f32, 8>;
  var total = 0.0;
  for (var j = 0u; j < cl_n; j++) { total += cl_tau[j].x; }
  if (total <= 0.0) { return K; }
  let ratio = dv_knot_ratio(total);
  var acc = 0.0; var q = 0u; var last = 0.0;
  for (var j = 0u; j < cl_n; j++) {
    let c = cl_tau[j];
    let lo = c.y - c.z; let hi = c.y + c.z;
    while (q < 8u && dv_knot(ratio, q) <= acc + c.x) {
      K[q] = mix(lo, hi, clamp((dv_knot(ratio, q) - acc) / c.x, 0.0, 1.0)); q += 1u;
    }
    acc += c.x; last = hi;
  }
  while (q < 8u) { K[q] = last; q += 1u; }
  return K;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = textureDimensions(out_t);
  if (any(id.xy >= dims)) { return; }
  let h = vec2f(id.xy);
  var E = vec3f(0.0); var tr = vec3f(1.0); var tau = 0.0; var dl2 = 1.0;
  var i = 0u;
  while (i < fr.pages.x) {
    // The galaxy's pages end where the next one's begin; its first always counts, also when the record holds no number.
    let first = i; let galaxy = recs[i].block.w; let box = recs[i].rect;
    i++;
    while (i < fr.pages.x && recs[i].block.w == galaxy) { i++; }
    if (any(h < box.xy) || any(h > box.zw)) { continue; }
    // The first of its pages that holds the ray, and the page before it while that fades.
    var got: Segs; var have = false; var w_old = 0.0;
    for (var j = first; j < i; j++) {
      let w = recs[j].lim.w;
      if (have && w >= 0.0) { continue; }
      pg = recs[j];
      let ray = cl_ray(ClosureCam(fr.r0, fr.r1, fr.r2, pg.now_at), h);
      dl2 = dot(ray.d, ray.d);
      if (!cl_covered(ray.o, ray.d)) { continue; }
      let s = segments(ray.o, ray.d);
      if (!have) { got = s; have = true; continue; }
      for (var k = 0u; k < CL_K; k++) { got.E[k] = mix(got.E[k], s.E[k], -w); got.at[k] = mix(got.at[k], s.at[k], -w); }
    }
    if (!have) {
      // A ray no page holds: the edge of the first stands until its patch comes.
      pg = recs[first];
      let ray = cl_ray(ClosureCam(fr.r0, fr.r1, fr.r2, pg.now_at), h);
      got = segments(ray.o, ray.d);
    }
    for (var k = 0u; k < CL_K; k++) {
      let c = got.E[k];
      E += tr * c.xyz;
      if (c.w <= 0.0) { continue; }
      tr *= exp(-fr.k_ext.xyz * c.w); tau += c.w;
      if (cl_n < CL_N) { cl_tau[cl_n] = vec3f(c.w, got.at[k]); cl_n++; } else { cl_tau[CL_N - 1u].x += c.w; }
    }
  }
  let K = cl_knots();
  var a = vec4f(K[0], K[1], K[2], K[3]);
  var b = vec4f(K[4], K[5], K[6], K[7]);
  var t = vec4f(tau, E * fr.k_ext.w / (fr.mix.y * dl2 * sqrt(dl2)));
  if (fr.mix.x > 0.0) {
    let q = textureLoad(t_still_t, id.xy, 0);
    if (q.x > 0.0) {
      let w = select(1.0, fr.mix.x, t.x > 0.0); // no dust, no depths to mix
      a = mix(a, textureLoad(t_still_a, id.xy, 0), w); b = mix(b, textureLoad(t_still_b, id.xy, 0), w);
    }
    t = mix(t, q, fr.mix.x);
  }
  textureStore(out_a, id.xy, a);
  textureStore(out_b, id.xy, b);
  textureStore(out_t, id.xy, t);
}
