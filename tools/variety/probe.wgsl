// Objects alone on the sky: the march's own code (vt_prims_march) without the galaxy round them.
struct Probe { eye: vec3f, focal: f32, right: vec3f, n: vec2f, down: vec3f, far: f32, fwd: vec3f, first: f32, step: vec2f, jitter: vec2f }
@group(0) @binding(0) var<uniform> probe: Probe;
// Per pixel, added to what is there: high ions, hydrogen, [N II], [S II], young stars (per local area); map and tile reads, places, pieces.
@group(0) @binding(1) var<storage, read_write> shot: array<f32>;
var<private> rm_count: vec3f;
fn probe_ray(id: vec2u) -> array<f32, 8> {
  let q = (vec2f(id) + 0.5 + probe.jitter - 0.5 * probe.n) / probe.focal;
  var ray: VtRay;
  ray.o = vec3f(0.0);   // the eye is the origin: its place is in the frame's rows (vt_from_centre)
  ray.d = probe.fwd + q.x * probe.right + q.y * probe.down;
  ray.t0 = 0.0;
  ray.t1 = probe.far;
  ray.fp0 = 0.0;
  ray.fp_rate = length(ray.d) / probe.focal;
  ray.jitter = fract(52.9829189 * fract(dot(vec2f(id) + 5.588 * probe.first, vec2f(0.06711056, 0.00583715))));
  var hits: VtMarchHits;
  var light = vec4f(0.0);
  var young = 0.0;
  rm_count = vec3f(0.0);
  // Two spans, as when a node's wall cuts the object: the pieces must add up.
  for (var k = 0u; k < 2u; k++) {
    var s: VtSpan;
    s.n = 1u;
    s.t0 = 0.47 * f32(k) * probe.far;
    s.t1 = select(0.47 * probe.far, probe.far, k == 1u);
    vt_prims_march(s, ray, &hits);
    for (var i = 0u; i < hits.nebs; i++) {
      let g = hits.neb[i];
      let part = vt_gauss_cdf(s.t1 - g.t, 1.0 / g.rate) - g.at;
      light += g.val * part;
      young += g.young * part;
    }
  }
  return array<f32, 8>(light.x, light.y, light.z, light.w, young, rm_count.x, rm_count.y, rm_count.z);
}
@compute @workgroup_size(8, 8)
fn shoot(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= probe.n.x || f32(id.y) >= probe.n.y) { return; }
  let v = probe_ray(id.xy);
  for (var c = 0u; c < 8u; c++) { shot[8u * (id.x + u32(probe.n.x) * id.y) + c] += v[c]; }
}
