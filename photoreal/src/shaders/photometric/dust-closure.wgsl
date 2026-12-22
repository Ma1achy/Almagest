// Closure pages for a distant camera (photometric/volume/closure.ts). A page
// holds, for one camera, the light and optical depth of a few depth segments
// along every half-resolution ray, each attenuated only by the dust since its
// own front. Segments join at planes facing the page's camera, so a nearby
// camera reads each one at its own parallax and attenuates it afresh.
// Shared by the page march (dust-closure-march.wgsl) and the reader
// (dust-closure-read.wgsl); each binds ClosureU as `cl`.
const CL_K: u32 = 4u;

// Rotation rows with w = cx, cy, focal; at = ray origin relative to the page's, w = axial shift.
struct ClosureCam { r0: vec4f, r1: vec4f, r2: vec4f, at: vec4f }
struct ClosureU {
  now: ClosureCam,
  page: ClosureCam,
  cuts: vec4f,        // the three planes, along the page's view axis from its origin
  lim: vec4f,         // x, y near and far (axial, from the origin), z field filter (fraction of a step), w light scale of the store
  size: vec4f,        // xy the page's march texels, z half-depth of the content about the origin
  k_ext: vec4f,       // w = source area (flux_cfg.y)
  grid: vec4u,        // slice, slices, first point, points
  jitter: array<vec4f, 32>,
}
struct ClosureRay { o: vec3f, d: vec3f }

// March texel h (integers at centres). A point near the content plus axial depth keeps f32 for a distant eye.
fn cl_ray(c: ClosureCam, h: vec2f) -> ClosureRay {
  let a = (2.0 * h + 1.0 - vec2f(c.r0.w, c.r1.w)) / c.r2.w;
  let s = c.r0.xyz * a.x + c.r1.xyz * a.y;
  return ClosureRay(c.at.xyz + s * c.at.w, s - c.r2.xyz);
}
// Front of segment j on a ray relative to the page's origin.
fn cl_cut(o: vec3f, d: vec3f, j: u32) -> f32 {
  if (j == 0u) { return cl.lim.x; }
  if (j >= CL_K) { return cl.lim.y; }
  let n = cl.page.r2.xyz;
  return clamp((cl.cuts[j - 1u] - dot(n, o)) / dot(n, d), cl.lim.x, cl.lim.y);
}
// March texel of a point (relative to the page's origin) in the page.
fn cl_project(p: vec3f) -> vec2f {
  let z = cl.page.at.w - dot(p, cl.page.r2.xyz);
  let a = vec2f(cl.page.r0.w, cl.page.r1.w) + cl.page.r2.w * vec2f(dot(p, cl.page.r0.xyz), dot(p, cl.page.r1.xyz)) / max(z, 1e-9);
  return 0.5 * a - 0.5;
}
// The page holds this ray's content: its nearest and farthest points lie inside.
fn cl_covered(o: vec3f, d: vec3f, dims: vec2f) -> bool {
  let a = cl_project(o - d * cl.size.z);
  let b = cl_project(o + d * cl.size.z);
  return all(min(a, b) >= vec2f(1.0)) && all(max(a, b) <= dims - 2.0);
}

// Depths at even steps of optical depth, for the light of stars in the dust.
var<private> cl_tau: array<f32, 4>;
var<private> cl_pos: array<f32, 4>;
var<private> cl_wid: array<f32, 4>;
fn cl_knots() -> array<f32, 8> {
  var K: array<f32, 8>;
  var total = 0.0;
  for (var j = 0u; j < CL_K; j++) { total += cl_tau[j]; }
  if (total <= 0.0) { return K; }
  var acc = 0.0; var q = 0u; var last = 0.0;
  for (var j = 0u; j < CL_K; j++) {
    if (cl_tau[j] <= 0.0) { continue; }
    let lo = cl_pos[j] - cl_wid[j]; let hi = cl_pos[j] + cl_wid[j];
    while (q < 8u && total * f32(q) / 7.0 <= acc + cl_tau[j]) {
      K[q] = mix(lo, hi, clamp((total * f32(q) / 7.0 - acc) / cl_tau[j], 0.0, 1.0)); q += 1u;
    }
    acc += cl_tau[j]; last = hi;
  }
  while (q < 8u) { K[q] = last; q += 1u; }
  return K;
}
