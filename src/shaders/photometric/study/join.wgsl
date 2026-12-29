// How the studied nebula joins the march (study-wgsl.ts): its light on this ray, once, in the span where the ray passes nearest.
var<private> st_on: bool;
var<private> st_t: f32;
var<private> st_rate: f32;
var<private> st_at: f32;
var<private> st_rgb: array<vec3f, ST_BLOCKS>;
fn st_glow(s: VtSpan, q: VtPrim, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let vv = max(dot(dl, dl), 1e-30);
  let at = max(-dot(oc, dl) / vv, ray.t0);
  if (at < s.t0 || at >= s.t1) { return; }
  let per = q.params.x;
  let r = st_ray(oc, dl, per);
  let a = max(r.a, ray.t0 * r.speed);
  if (r.b <= a) { return; }
  for (var c = 0u; c < ST_CHANNELS; c++) { st_out[c] = 0.0; }
  let px = (ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw * per;
  st_look(r.o, r.d, a, r.b, px, ray.jitter);
  // Column in the object's units to light per world area.
  let power = study[STUDY_FRAME].w * lw * lw * per * per;
  for (var b = 0u; b < ST_BLOCKS; b++) {
    var rgb = vec3f(0.0);
    for (var c = 0u; c < ST_CHANNELS; c++) { rgb += st_out[c] * study[STUDY_COLOURS + b * ST_CHANNELS + c].xyz; }
    st_rgb[b] = rgb * power;
  }
  // A narrow place well inside the span, so that all of it is counted there.
  let wide = min(0.05 * (r.b - a) / r.speed, 0.1 * (s.t1 - s.t0));
  st_t = clamp(at, s.t0 + 0.4 * (s.t1 - s.t0) * step(s.t1 - s.t0, 10.0 * wide) + 5.0 * wide, max(s.t1 - 5.0 * wide, s.t0 + 5.0 * wide));
  st_rate = 1.0 / wide;
  st_at = vt_gauss_cdf(s.t0 - st_t, wide);
  st_on = true;
}
fn st_light(t1: f32) -> Light {
  let at = vt_gauss_cdf(t1 - st_t, 1.0 / st_rate);
  if (at <= st_at) { return l_zero(); }
  var j = l_zero();
  for (var b = 0u; b < ST_BLOCKS; b++) { j += l_mul(l_each(st_rgb[b]), l_block(b)); }
  j = j * (at - st_at);
  st_at = at;
  return j;
}
