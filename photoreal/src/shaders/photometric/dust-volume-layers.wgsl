// Puts a depth layer of the dust march in front of the next one, whose rays
// are twice as far apart (dust-volume-march.wgsl KsRate). Run from the back.
// Light and transmittance are interpolated, never optical depth, so the light
// that passes between far clumps is kept on average.
@group(0) @binding(0) var<uniform> obs: array<vec4f, 10>;   // ObsUniform; [9].xyz = extinction per band
@group(0) @binding(1) var near_a: texture_2d<f32>;
@group(0) @binding(2) var near_b: texture_2d<f32>;
@group(0) @binding(3) var near_t: texture_2d<f32>;
@group(0) @binding(4) var near_d: texture_2d<f32>;
@group(0) @binding(5) var far_a: texture_2d<f32>;
@group(0) @binding(6) var far_b: texture_2d<f32>;
@group(0) @binding(7) var far_t: texture_2d<f32>;
@group(0) @binding(8) var far_d: texture_2d<f32>;
@group(0) @binding(9) var out_a: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var out_b: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var out_t: texture_storage_2d<rgba32float, write>;
@group(0) @binding(12) var out_d: texture_storage_2d<rgba32float, write>;
// This texel's place on the far grid: x * c + yz. Far rays may stand anywhere in their blocks, and move from frame to frame.
@group(0) @binding(13) var<uniform> grid: vec4f;

// Catmull-Rom weights at f from p1 to p2.
fn weights(f: f32) -> vec4f {
  return vec4f(((2.0 - f) * f - 1.0) * f, (3.0 * f - 5.0) * f * f + 2.0, ((4.0 - 3.0 * f) * f + 1.0) * f, (f - 1.0) * f * f) * 0.5;
}
// Held between p1 and p2 so an edge cannot ring.
fn between(p: array<vec4f, 4>, w: vec4f) -> vec4f {
  return clamp(w.x * p[0] + w.y * p[1] + w.z * p[2] + w.w * p[3], min(p[1], p[2]), max(p[1], p[2]));
}

// Depth at which this fraction of the layer's optical depth is passed (eight knots, equal shares).
fn knot(a: vec4f, b: vec4f, q: f32) -> f32 {
  let x = clamp(q, 0.0, 1.0) * 7.0;
  let i = min(u32(x), 6u);
  let lo = select(b[(i) & 3u], a[i & 3u], i < 4u);
  let hi = select(b[(i + 1u) & 3u], a[(i + 1u) & 3u], i + 1u < 4u);
  return mix(lo, hi, x - f32(i));
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let c = vec2<i32>(id.xy);
  let dims = vec2<i32>(textureDimensions(near_t));
  if (any(c >= dims)) { return; }
  let top = vec2<i32>(textureDimensions(far_t)) - 1;
  let k = obs[9].xyz;
  let kv = max((k.x + k.y + k.z) / 3.0, 1e-12);
  let u = vec2f(c) * grid.x + grid.yz;
  let base = vec2<i32>(floor(u));
  let at = u - floor(u);
  let wx = weights(at.x);
  var row: array<vec4f, 4>;
  for (var y = -1; y < 3; y++) {
    var p: array<vec4f, 4>;
    for (var x = -1; x < 3; x++) {
      let v = textureLoad(far_t, clamp(base + vec2<i32>(x, y), vec2<i32>(0), top), 0);
      p[x + 1] = vec4f(exp(-min(kv * v.x, 60.0)), v.yzw);
    }
    row[y + 1] = between(p, wx);
  }
  let f = between(row, weights(at.y));
  let tau_f = -log(max(f.x, 1e-26)) / kv;
  // Depths, weighted by the column (knots) and the light (moments) they describe.
  var fa = vec4f(0.0);
  var fb = vec4f(0.0);
  var fm = vec3f(0.0);
  var mass = 0.0;
  for (var y = 0; y < 2; y++) {
    for (var x = 0; x < 2; x++) {
      let q = clamp(base + vec2<i32>(x, y), vec2<i32>(0), top);
      let w = select(1.0 - at.x, at.x, x == 1) * select(1.0 - at.y, at.y, y == 1);
      let m = w * textureLoad(far_t, q, 0).x;
      mass += m;
      fa += m * textureLoad(far_a, q, 0);
      fb += m * textureLoad(far_b, q, 0);
      let d = textureLoad(far_d, q, 0);
      fm += w * d.z * vec3f(1.0, d.x, d.y * d.y + d.x * d.x);
    }
  }
  fa /= max(mass, 1e-30);
  fb /= max(mass, 1e-30);
  let n = textureLoad(near_t, c, 0);
  let na = textureLoad(near_a, c, 0);
  let nb = textureLoad(near_b, c, 0);
  let nd = textureLoad(near_d, c, 0);
  let trans = exp(-min(k * n.x, vec3f(60.0)));
  let tau = n.x + tau_f;
  var ka = na;
  var kb = nb;
  if (tau_f > 0.0 && mass > 0.0) {
    var kn: array<f32, 8>;
    for (var q = 0u; q < 8u; q++) {
      let t = tau * f32(q) / 7.0;
      kn[q] = select(knot(fa, fb, (t - n.x) / tau_f), knot(na, nb, t / max(n.x, 1e-30)), n.x > 0.0 && t <= n.x);
    }
    ka = vec4f(kn[0], kn[1], kn[2], kn[3]);
    kb = vec4f(kn[4], kn[5], kn[6], kn[7]);
  }
  textureStore(out_a, c, ka);
  textureStore(out_b, c, kb);
  textureStore(out_t, c, vec4f(tau, n.yzw + trans * f.yzw));
  let m = nd.z * vec3f(1.0, nd.x, nd.y * nd.y + nd.x * nd.x) + fm * ((trans.x + trans.y + trans.z) / 3.0);
  let mean = m.y / max(m.x, 1e-30);
  textureStore(out_d, c, vec4f(select(vec3f(0.0), vec3f(mean, sqrt(max(m.z / max(m.x, 1e-30) - mean * mean, 0.0)), m.x), m.x > 0.0), nd.w));
}
