// Appended to the march (dust-volume-march.wgsl): its one ray walk, m_march,
// with DV_SEGMENTED on and the cuts at the planes of a closure page
// (dust-closure.wgsl).
// #import ./dust-closure.wgsl
@group(2) @binding(2) var<uniform> cl: ClosureU;
@group(0) @binding(12) var cl_out_dist: texture_storage_2d_array<r32float, write>;
@group(0) @binding(30) var cl_out_seg: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(34) var cl_out_turn: texture_storage_2d_array<rgba16float, write>;

fn cl_point(g: vec2u, p: u32) -> vec3f {
  var r: vec3<u32>;
  for (var d = 0u; d < 3u; d++) {
    let k = dv_blue_index(g, d);
    r[d] = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  }
  return dv_texel_jitter(cl.jitter[p].xyz, r);
}

// `origin` is the page's ray origin in the frame of this uniform's camera. part 0: the whole ray, split at the joins;
// 1: what a page inside a galaxy stores; 2: what it leaves to each frame.
fn cl_ray_march(gid: vec2u, jit: vec3f, origin: vec3f, part: u32) {
  let xp = vec2f(gid) * 2.0 + 2.0 * jit.yz;
  m_aim(xp, jit.x);
  sg_reset();
  sg_smooth = cl.plane.w;
  let near = obs.reserved0.z - obs.screen_cfg.z;
  var r0 = near;
  var r1 = 1e20;
  let o = m_eye - origin;
  let rim = cl_cut(o, m_dir, 0u);
  if (part == 1u) { r0 = max(near, rim); }
  if (part == 2u) { r1 = max(near, rim); }
  for (var j = 0u; j < CL_K; j++) { sg_end[j] = select(max(r0, cl_cut(o, m_dir, j + 1u)), 1e30, part == 2u || j == CL_K - 1u); }
  _ = m_march(xp, r0, r1);
}

var<private> cl_od: array<f32, 4>;
// Mean over the page's points of one texel's ray. Dust is averaged as transmittance or as optical depth (size.w);
// the second is darker by 4 levels at the Sun, and which is right there is open.
var<private> cl_E: array<vec3f, 4>;
var<private> cl_dist: array<f32, 4>;
fn cl_mean(gid: vec2u, first: u32, n: u32, origin: vec3f, part: u32) {
  let kv = dv_lum(obs.k_ext_flags.xyz);
  var T: array<f32, 4>;
  var M: array<vec2f, 4>;
  for (var j = 0u; j < CL_K; j++) { cl_E[j] = vec3f(0.0); }
  for (var p = 0u; p < n; p++) {
    cl_ray_march(gid, cl_point(gid, first + p), origin, part);
    var behind = 0.0;
    for (var q = CL_K; q > 0u; q--) {
      let j = q - 1u;
      let tr = exp(-kv * sg_tau[j]);
      cl_E[j] += sg_E[j] / f32(n);
      T[j] += select(tr, sg_tau[j], cl.size.w > 0.5) / f32(n);
      let V = sg_V[j] + tr * behind;
      // Dust and clusters by the contrast they show squared, smooth light by a little of its own.
      let w = V * (V * sg_q0[j] - 2.0 * sg_q1[j]) + sg_q2[j] + sg_smooth * sg_smooth * sg_me[j].x * sg_me[j];
      M[j] += select(vec2f(0.0), w, w.x > 0.0);
      behind = dv_lum(sg_E[j]) + tr * behind;
    }
  }
  for (var j = 0u; j < CL_K; j++) {
    cl_od[j] = select(max(0.0, -log(max(T[j], 1e-30)) / kv), T[j], cl.size.w > 0.5);
    cl_dist[j] = select(1e30, M[j].y / max(M[j].x, 1e-30), M[j].x > 0.0);
    // A weight lost to rounding must not send the reader outside the content.
    if (cl.cuts.w <= 0.0 && M[j].x > 0.0) { cl_dist[j] = clamp(cl_dist[j], cl.lim.x, cl.lim.y); }
  }
}

// Dust scatters light mostly forwards, so what a page stores fades and brightens as the view turns. Per light cell
// and segment: the change of light per unit kappa from the page's view axis to the one at the end of its use.
@compute @workgroup_size(8, 8, 1)
fn cl_turn(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(cl_out_turn))) { return; }
  let xp = 2.0 * (vec2f(id.xy) + 0.5) * u_acc.cfg.z;
  m_aim(xp, 0.5);
  let origin = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o = m_eye - origin;
  let end = m_dir + cl.page.r2.xyz - cl.turn.xyz;
  let fp_rate = m_dlen * 2.0 / obs.reserved0.y;
  for (var k = 0u; k < CL_K; k++) {
    // The dust is near the joins: a segment's middle, or its join when it is an outer one.
    let a = cl_cut(o, m_dir, max(k, 1u)); let b = cl_cut(o, m_dir, min(k + 1u, CL_K - 1u));
    let t = 0.5 * (a + b);
    let p = m_eye + m_dir * t;
    let fp = max(t + obs.screen_cfg.z, 0.0) * fp_rate;
    let dj = froxel_light(p, end, fp) - froxel_light(p, m_dir, fp);
    textureStore(cl_out_turn, id.xy, k, vec4f(dj * cl.lim.w, 0.0));
  }
}

// One slice of a page: every `slices`-th row pair, for the page's own camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_build(@builtin(global_invocation_id) id: vec3u) {
  let gid = vec2u(id.x, 2u * (cl.grid.y * (id.y / 2u) + cl.grid.x) + (id.y & 1u));
  if (any(vec2f(gid) < cl.need.xy) || any(vec2f(gid) >= cl.need.zw)) { return; }
  cl_mean(gid, cl.grid.z, cl.grid.w, vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w), select(0u, 1u, cl.cuts.w > 0.0));
  for (var j = 0u; j < CL_K; j++) {
    textureStore(cl_out_seg, gid, j, vec4f(cl_E[j] * cl.lim.w, cl_od[j]));
    textureStore(cl_out_dist, gid, j, vec4f(cl_dist[j], 0.0, 0.0, 0.0));
  }
}

// March the rays entering the frame, which the page does not hold, for this frame's camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_fill(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(out_t))) { return; }
  let ray = cl_ray(cl.now, vec2f(id.xy));
  if (cl_covered(ray.o, ray.d)) { return; }
  let origin = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) - cl.now.at.xyz;
  cl_mean(id.xy, 0u, select(2u, 1u, cl.cuts.w > 0.0), origin, 0u);
  var E = vec3f(0.0);
  var tr = vec3f(1.0);
  for (var k = 0u; k < CL_K; k++) {
    E += tr * cl_E[k];
    tr *= exp(-obs.k_ext_flags.xyz * cl_od[k]);
    let a = select(cl_cut(ray.o, ray.d, k), cl.lim.x, k == 0u); let b = cl_cut(ray.o, ray.d, k + 1u);
    let s = select(clamp(cl_dist[k], a, max(a, b)), 0.5 * (a + b), cl_dist[k] > 1e29);
    cl_tau[k + 1u] = cl_od[k]; cl_pos[k + 1u] = s; cl_wid[k + 1u] = max(min(s - a, b - s), 0.0);
  }
  let K = cl_knots();
  let dl = length(ray.d);
  textureStore(out_a, id.xy, vec4f(K[0], K[1], K[2], K[3]));
  textureStore(out_b, id.xy, vec4f(K[4], K[5], K[6], K[7]));
  textureStore(out_t, id.xy, vec4f(cl_od[0] + cl_od[1] + cl_od[2] + cl_od[3], E * obs.flux_cfg.y / (dl * dl * dl)));
}

// Inside a galaxy: the part nearer than a page, for this frame's camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_near(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(out_t))) { return; }
  let origin = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) - cl.now.at.xyz;
  cl_mean(id.xy, 0u, 1u, origin, 2u);
  textureStore(out_a, id.xy, vec4f(cl_E[0] * cl.lim.w, cl_od[0]));
  textureStore(out_b, id.xy, vec4f(min(cl_dist[0], CL_NONE), 0.0, 0.0, 0.0));
}
