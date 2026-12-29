// Closure pages (photometric/volume/closure.ts). A page holds, for one camera,
// the light and optical depth of a few depth segments along every
// half-resolution ray, each attenuated only by the dust since its own front.
// Segments join at surfaces fixed in the world: planes parallel to the disc,
// with its dust layer between them, when the camera is distant (facing the camera
// when a disc is edge-on), spheres about its eye inside a galaxy. A nearby camera
// reads each one at its own parallax and attenuates it afresh. Inside, what is
// nearer than the first sphere is marched every frame.
// Shared by the page march (dust-closure-march.wgsl) and the reader
// (dust-closure-read.wgsl); each binds ClosureU as `cl`.
const CL_K: u32 = 4u;
const CL_NONE: f32 = 6e4; // a depth of nothing, in the half floats of the planes

// Rotation rows with w = cx, cy, focal; at = ray origin relative to the page's, w = axial shift.
struct ClosureCam { r0: vec4f, r1: vec4f, r2: vec4f, at: vec4f }
struct ClosureU {
  now: ClosureCam,
  page: ClosureCam,
  cuts: vec4f,        // xyz joins: planes along `plane` from the page's origin, front first, or radii about it; w radius marched every frame (0: planes)
  lim: vec4f,         // x, y near and far (axial, from the origin), z 1: read light through a 3 x 3 tent, w light scale of the store
  size: vec4f,        // xy the page's march texels, z half-depth of the content about the origin, w 1: average optical depth over the points, 0: transmittance
  need: vec4f,        // the texels this page marches: x0, y0, x1, y1 (exclusive)
  k_ext: vec4f,       // w = source area (flux_cfg.y)
  grid: vec4u,        // slice, slices, first point, points
  plane: vec4f,       // xyz normal of the join planes, towards the camera: a disc's, or the page's view axis; w weight of smooth starlight in a segment's depth
  turn: vec4f,        // xyz view axis at the end of the page's use (its own when held), w how far towards it this frame's has turned
  jitter: array<vec4f, 32>,
}
struct ClosureRay { o: vec3f, d: vec3f }

// March texel h (integers at centres). A point near the content plus axial depth keeps f32 for a distant eye.
fn cl_ray(c: ClosureCam, h: vec2f) -> ClosureRay {
  let a = (2.0 * h + 1.0 - vec2f(c.r0.w, c.r1.w)) / c.r2.w;
  let s = c.r0.xyz * a.x + c.r1.xyz * a.y;
  return ClosureRay(c.at.xyz + s * c.at.w, s - c.r2.xyz);
}
// Where a ray from inside a sphere about the page's origin leaves it.
fn cl_exit(o: vec3f, d: vec3f, R: f32) -> f32 {
  let a = dot(d, d); let b = dot(o, d);
  return max((-b + sqrt(max(b * b - a * (dot(o, o) - R * R), 0.0))) / a, cl.lim.x);
}
// Front of segment j on a ray relative to the page's origin.
fn cl_cut(o: vec3f, d: vec3f, j: u32) -> f32 {
  if (cl.cuts.w > 0.0) {
    if (j >= CL_K) { return cl.lim.y; }
    var R = cl.cuts.w;
    if (j > 0u) { R = cl.cuts[j - 1u]; }
    return cl_exit(o, d, R);
  }
  if (j == 0u) { return cl.lim.x; }
  if (j >= CL_K) { return cl.lim.y; }
  let n = cl.plane.xyz;
  return clamp((cl.cuts[j - 1u] - dot(n, o)) / dot(n, d), cl.lim.x, cl.lim.y);
}
// March texel of a point (relative to the page's origin) in the page.
fn cl_project(p: vec3f) -> vec2f {
  let z = cl.page.at.w - dot(p, cl.page.r2.xyz);
  let a = vec2f(cl.page.r0.w, cl.page.r1.w) + cl.page.r2.w * vec2f(dot(p, cl.page.r0.xyz), dot(p, cl.page.r1.xyz)) / max(z, 1e-9);
  return 0.5 * a - 0.5;
}
// The page holds this ray's content: its nearest and farthest points lie inside.
fn cl_covered(o: vec3f, d: vec3f) -> bool {
  let lo = cl.need.xy + 1.0; let hi = cl.need.zw - 2.0;
  if (cl.cuts.w > 0.0) {
    // A line's image is a line: its two ends decide.
    let p = o + d * cl_exit(o, d, cl.cuts.w); let q = o + d * cl.lim.y;
    if (min(-dot(p, cl.page.r2.xyz), -dot(q, cl.page.r2.xyz)) <= 0.0) { return false; }
    let u = cl_project(p); let v = cl_project(q);
    return all(min(u, v) >= lo) && all(max(u, v) <= hi);
  }
  let a = cl_project(o - d * cl.size.z);
  let b = cl_project(o + d * cl.size.z);
  return all(min(a, b) >= lo) && all(max(a, b) <= hi);
}

// Slot 0 is the part marched this frame, then the page's segments.
const CL_N: u32 = 5u;
// Depths at even steps of optical depth, for the light of stars in the dust.
var<private> cl_tau: array<f32, 5>;
var<private> cl_pos: array<f32, 5>;
var<private> cl_wid: array<f32, 5>;
fn cl_knots() -> array<f32, 8> {
  var K: array<f32, 8>;
  var total = 0.0;
  for (var j = 0u; j < CL_N; j++) { total += cl_tau[j]; }
  if (total <= 0.0) { return K; }
  var acc = 0.0; var q = 0u; var last = 0.0;
  for (var j = 0u; j < CL_N; j++) {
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
