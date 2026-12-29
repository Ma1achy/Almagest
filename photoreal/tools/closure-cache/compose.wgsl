// Compose segments front to back for a camera: group k from the cached (anchor)
// set when bit k of `mask` is set, otherwise from the set built for this camera.
struct Cam { r0: vec4f, r1: vec4f, r2: vec4f, eye: vec4f } // rows, w = cx, cy, focal; eye = rebased origin relative to the anchor's, w = axial shift
struct P {
  now: Cam, old: Cam,
  radii: array<vec4f, 4>,
  k_ext: vec4f,       // w = flux_cfg.y (source area)
  cfg: vec4u,         // x group size (cached layers per 16), y mask, z flags, w unused
  lim: vec4f,         // x near, y far (axial, rebased), z 1 inside, w march texels per stored ray along each axis
  plane: vec4f,       // xyz normal of planar cuts, w = 1 for planes, 0 for spheres about the anchor eye
}
@group(0) @binding(0) var<uniform> u: P;
@group(0) @binding(1) var new_seg: texture_2d_array<f32>;
@group(0) @binding(2) var new_dist: texture_2d_array<f32>;
@group(0) @binding(3) var old_seg: texture_2d_array<f32>;
@group(0) @binding(4) var old_dist: texture_2d_array<f32>;
@group(0) @binding(5) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(7) var out_t: texture_storage_2d<rgba32float, write>;
@group(0) @binding(8) var<storage, read_write> miss: array<atomic<u32>, 20>;
const F_DEPTH = 1u;      // reproject at the stored content depth, not the segment's middle
const F_CUBIC = 2u;      // Catmull-Rom (clamped) instead of bilinear
const F_FRESHKNOT = 4u;  // star knots and tau from the set built for this camera
const F_NEAREST = 8u;

fn cut(o: vec3f, d: vec3f, j: u32) -> f32 {
  if (j == 0u) { return u.lim.x; }
  if (j == 16u) { return u.lim.y; }
  let R = u.radii[(j - 1u) / 4u][(j - 1u) % 4u];
  if (u.plane.w > 0.5) { return clamp((R - dot(u.plane.xyz, o)) / dot(u.plane.xyz, d), u.lim.x, u.lim.y); }
  let a = dot(d, d); let b = dot(o, d);
  let q = b * b - a * (dot(o, o) - R * R);
  return select(u.lim.x, clamp((-b + sqrt(max(q, 0.0))) / a, u.lim.x, u.lim.y), q > 0.0);
}
// Half-resolution texel coordinate (integers at texel centres) in the anchor view.
fn project(p: vec3f) -> vec3f {
  let q = p - u.old.eye.xyz;
  let z = u.old.eye.w - dot(q, u.old.r2.xyz);
  let a = vec2f(u.old.r0.w, u.old.r1.w) + u.old.r2.w * vec2f(dot(q, u.old.r0.xyz), dot(q, u.old.r1.xyz)) / max(z, 1e-9);
  let h = 0.5 * a / u.lim.w - 0.5;
  let n = round(h);
  return vec3f(select(h, n, abs(h - n) < vec2f(2e-3)), z);
}
struct Ray { o: vec3f, d: vec3f }
// The renderer's own parametrisation: a point near the content plus axial depth, precise for a distant eye.
fn ray(c: Cam, h: vec2f, step: f32) -> Ray {
  let a = ((2.0 * h + 1.0) * step - vec2f(c.r0.w, c.r1.w)) / c.r2.w;
  let s = c.r0.xyz * a.x + c.r1.xyz * a.y;
  return Ray(c.eye.xyz + s * c.eye.w, s - c.r2.xyz);
}
fn cubic(f: f32) -> vec4f {
  let f2 = f * f; let f3 = f2 * f;
  return vec4f(-0.5 * f + f2 - 0.5 * f3, 1.0 - 2.5 * f2 + 1.5 * f3, 0.5 * f + 2.0 * f2 - 1.5 * f3, -0.5 * f2 + 0.5 * f3);
}
fn fetch(h: vec2f, k: i32, dims: vec2i) -> vec4f {
  if ((u.cfg.z & F_NEAREST) != 0u) { return textureLoad(old_seg, clamp(vec2i(round(h)), vec2i(0), dims - 1), k, 0); }
  let b = floor(h); let f = h - b; let i = vec2i(b);
  var c: array<vec4f, 4>;
  for (var q = 0; q < 4; q++) { c[q] = textureLoad(old_seg, clamp(i + vec2i(q & 1, q >> 1), vec2i(0), dims - 1), k, 0); }
  if ((u.cfg.z & F_CUBIC) == 0u) { return mix(mix(c[0], c[1], f.x), mix(c[2], c[3], f.x), f.y); }
  let wx = cubic(f.x); let wy = cubic(f.y);
  var s = vec4f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    s += wx[x] * wy[y] * textureLoad(old_seg, clamp(i + vec2i(x, y) - 1, vec2i(0), dims - 1), k, 0);
  } }
  return clamp(s, min(min(c[0], c[1]), min(c[2], c[3])), max(max(c[0], c[1]), max(c[2], c[3])));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let dims = vec2i(textureDimensions(out_t));
  let g = vec2i(id.xy);
  if (any(g >= dims)) { return; }
  let now = ray(u.now, vec2f(g), 1.0);
  let o = now.o; let d = now.d; let dl = length(d);
  let G = u.cfg.x;
  var E = vec3f(0.0);
  var tr = vec3f(1.0);
  var tau: array<f32, 16>;
  var pos: array<f32, 16>;
  var wid: array<f32, 16>;
  var n = 0u;
  let odims = vec2i(textureDimensions(old_seg));
  let old_knots = (u.cfg.z & F_FRESHKNOT) == 0u;
  for (var k = 0u; k * G < 16u; k++) {
    let s0 = cut(o, d, k * G);
    let s1 = cut(o, d, (k + 1u) * G);
    var cached = (u.cfg.y & (1u << k)) != 0u;
    if (cached) {
      var s = select(0.5 * (s0 + s1), 2.0 * s0 * s1 / max(s0 + s1, 1e-9), u.lim.z > 0.5);
      var h = project(o + d * s);
      if ((u.cfg.z & F_DEPTH) != 0u) {
        for (var it = 0; it < 3; it++) {
          let q = clamp(vec2i(round(h.xy)), vec2i(0), odims - 1);
          let r = textureLoad(old_dist, q, k, 0).x;
          if (r > 1e29) { break; }
          let a = ray(u.old, vec2f(q), u.lim.w);
          s = clamp(dot(a.o + a.d * r - o, d) / (dl * dl), s0, max(s1, s0));
          h = project(o + d * s);
        }
      }
      if (h.z <= 0.0 || any(h.xy < vec2f(-0.5)) || any(h.xy > vec2f(odims) - 0.5)) {
        cached = false;
        atomicAdd(&miss[k], 1u);
      } else {
        let c = fetch(h.xy, i32(k), odims);
        E += tr * c.xyz;
        tr *= exp(-u.k_ext.xyz * c.w);
        if (old_knots) { tau[n] = c.w; pos[n] = s; wid[n] = max(min(s - s0, s1 - s), 0.0); n += 1u; }
      }
    }
    if (!cached || !old_knots) {
      for (var j = k * G; j < (k + 1u) * G; j++) {
        let c = textureLoad(new_seg, g, j, 0);
        if (!cached) { E += tr * c.xyz; tr *= exp(-u.k_ext.xyz * c.w); }
        if (c.w <= 0.0) { continue; }
        let a = cut(o, d, j); let b = cut(o, d, j + 1u);
        let v = textureLoad(new_dist, g, j, 0).x;
        let r = select(clamp(v, a, max(a, b)), 0.5 * (a + b), v > 1e29);
        tau[n] = c.w; pos[n] = r; wid[n] = max(min(r - a, b - r), 0.0); n += 1u;
      }
    }
  }
  var total = 0.0;
  for (var j = 0u; j < n; j++) { total += tau[j]; }
  var K: array<f32, 8>;
  if (total > 0.0) {
    var acc = 0.0; var q = 0u; var last = 0.0;
    for (var j = 0u; j < n; j++) {
      if (tau[j] <= 0.0) { continue; }
      let lo = pos[j] - wid[j]; let hi = pos[j] + wid[j];
      while (q < 8u && total * f32(q) / 7.0 <= acc + tau[j]) {
        K[q] = mix(lo, hi, clamp((total * f32(q) / 7.0 - acc) / tau[j], 0.0, 1.0)); q += 1u;
      }
      acc += tau[j]; last = hi;
    }
    while (q < 8u) { K[q] = last; q += 1u; }
  }
  textureStore(out_a, g, vec4f(K[0], K[1], K[2], K[3]));
  textureStore(out_b, g, vec4f(K[4], K[5], K[6], K[7]));
  textureStore(out_t, g, vec4f(total, E * u.k_ext.w / (dl * dl * dl)));
}
