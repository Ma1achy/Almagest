// One shell alone on the sky: the march's own code (remnant-march.wgsl) without the galaxy around it.
struct Probe { eye: vec3f, px: f32, right: vec3f, n: f32, down: vec3f, far: f32, fwd: vec3f, row: f32 }
@group(0) @binding(0) var<uniform> probe: Probe;
// Per pixel: hydrogen, [O III] and low ions per world area.
@group(0) @binding(1) var<storage, read_write> shot: array<vec4f>;
@compute @workgroup_size(8, 8)
fn shoot(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(probe.n);
  if (id.x >= n || id.y >= n) { return; }
  let q = (vec2f(id.xy) + 0.5 - 0.5 * probe.n) * probe.px;
  var ray: VtRay;
  ray.o = probe.eye + q.x * probe.right + q.y * probe.down;
  ray.d = probe.fwd;
  ray.t0 = 0.0;
  ray.t1 = probe.far;
  ray.fp0 = probe.px;
  ray.fp_rate = 0.0;
  var hits: VtMarchHits;
  var o = vec4f(0.0);
  // Two spans, as when a node's wall cuts the shell: the pieces must add up.
  for (var k = 0u; k < 2u; k++) {
    var s: VtSpan;
    s.n = 1u;
    s.t0 = 0.47 * f32(k) * probe.far;
    s.t1 = select(0.47 * probe.far, probe.far, k == 1u);
    hits.n = 0u;
    hits.glows = 0u;
    hits.nebs = 0u;
    vt_prims_march(s, ray, &hits);
    for (var i = 0u; i < hits.nebs; i++) {
      let g = hits.neb[i];
      let part = vt_gauss_cdf(s.t1 - g.t, 1.0 / g.rate) - g.at;
      o += vec4f(g.val.y, g.val.x, g.val.z + g.val.w, 0.0) * part;
    }
  }
  shot[id.x + n * id.y] = o;
}
