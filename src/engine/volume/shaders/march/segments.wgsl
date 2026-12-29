// Light and depth of a ray by segments, for pages, and where a ray may end. Part of dust-volume-march.wgsl.
// ------------------------------------------------------------ segments
// A closure page (dust-closure-march.wgsl) wants the same ray cut into depth
// segments, each lit and dimmed only by what lies past its own front. This
// constant is false in every other pipeline, and the hooks compile away.
override DV_SEGMENTED: bool = false;
const DV_SEGMENTS: u32 = 4u;
var<private> sg_end: array<f32, 4>;   // end of each segment in t (last: 1e30)
var<private> sg_i: u32;
var<private> sg_tr: vec3f;            // transmittance since this segment's front
var<private> sg_E: array<vec3f, 4>;
var<private> sg_tau: array<f32, 4>;
// A segment has one depth: where the detail it shows is. Of overlapping clouds
// the eye follows the one of most contrast, so depths are weighted by contrast
// squared. Step i of the dust takes a_i = e^dtau_i - 1 of all the light seen
// from behind it, V - F_i: V the light seen in all, F_i that from in front.
// V is known only at the end, so (a_i (V - F_i))^2 is kept as its three terms.
var<private> sg_F: f32;                // light seen so far in this segment
var<private> sg_V: array<f32, 4>;      // and in each when it ended
var<private> sg_q0: array<vec2f, 4>;   // sum of a^2, times distance
var<private> sg_q1: array<vec2f, 4>;   // a^2 F
var<private> sg_q2: array<vec2f, 4>;   // a^2 F^2, and compact light squared
var<private> sg_me: array<vec2f, 4>;   // smooth starlight, times distance
// Weight of smooth starlight's contrast, against 1 for dust, clusters and nebulae.
var<private> sg_smooth: f32;
fn sg_reset() {
  sg_i = 0u; sg_tr = vec3f(1.0); sg_F = 0.0;
  for (var j = 0u; j < DV_SEGMENTS; j++) { sg_E[j] = vec3f(0.0); sg_tau[j] = 0.0; sg_V[j] = 0.0; sg_q0[j] = vec2f(0.0); sg_q1[j] = vec2f(0.0); sg_q2[j] = vec2f(0.0); sg_me[j] = vec2f(0.0); }
}
fn sg_at(t: f32) {
  if (!DV_SEGMENTED) { return; }
  while (sg_i < DV_SEGMENTS - 1u && t >= sg_end[sg_i]) { sg_i += 1u; sg_tr = vec3f(1.0); sg_F = 0.0; }
}
// What is left of the segment holding t (after sg_at).
fn sg_room(t: f32) -> f32 {
  if (!DV_SEGMENTED) { return 1e30; }
  return sg_end[sg_i] - t;
}
fn sg_next(t: f32) -> f32 {
  if (!DV_SEGMENTED) { return 1e30; }
  for (var j = sg_i; j < DV_SEGMENTS; j++) { if (sg_end[j] > t) { return sg_end[j]; } }
  return 1e30;
}
fn sg_light(e: vec3f, t: f32, detail: f32) {
  if (!DV_SEGMENTED) { return; }
  sg_E[sg_i] += sg_tr * e;
  let w = dv_lum(sg_tr * e);
  let c = w * detail;
  sg_me[sg_i] += (w - c) * vec2f(1.0, t);
  sg_q2[sg_i] += c * c * vec2f(1.0, t);
  sg_F += w;
  sg_V[sg_i] = sg_F;
}
fn sg_dust(dtau: f32, step_t: vec3f, t: f32) {
  if (!DV_SEGMENTED) { return; }
  let a = exp(min(dv_lum(m_ext) * dtau, 8.0)) - 1.0; // deeper and V - F is lost to rounding
  let q = a * a * vec2f(1.0, t);
  sg_q0[sg_i] += q; sg_q1[sg_i] += q * sg_F; sg_q2[sg_i] += q * sg_F * sg_F;
  sg_tr *= step_t;
  sg_tau[sg_i] += dtau;
}

// Starlight across a gap with no dust (before, between and after the dust
// spans): stars only, attenuated by the column in front. Steps of two
// voxels of the stellar level geometry there (dv_level_w's levels grow
// away from the galaxy centre, as the content does), growing as the ray's
// least opaque band darkens (occ_grow); jittered per frame, so the
// accumulated frames stratify each step. The field is filtered to a
// fraction of the step (as the dust samples are).
fn star_gap(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let fp_rate = 2. * d_len / obs.reserved0.y;
  let gap_trans = m_trans;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(tau) * dv_level_w(eye+dir*t) / d_len, fp / d_len) * u_acc.cfg.y;
    sg_at(t);
    let dt = min(min(step, end - t), sg_room(t));
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
    sg_light(l_show(add), tm, 0.0);
    dv_moment(l_mul(add, gap_trans), tm);
    t += dt;
  }
  return l_mul(j, gap_trans);
}

// The column is independent of the observing filters. Radiance can
// terminate only when even the least opaque band is dark.
fn dv_termination_rate(k_ext: Light, column: bool) -> f32 {
  return select(l_lo(k_ext), 0.0, column);
}
// Optical depth in that band where radiance ends: transmittance e^-7
// (0.09%). The raster-stage readbacks that report tau_V (tauV,
// emissionNoDust, lineHa) keep the deeper e^-11.
fn dv_termination_tau() -> f32 {
  return select(7.0, 11.0, obs.counts_pad.z == 2u && (obs.counts_pad.w & 0xffu) == 1u);
}
