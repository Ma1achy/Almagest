// Appended to the march (dust-volume-march.wgsl): whole rays cut at three
// distances from the eye, for the average by layers (dust-layers.wgsl). The
// same walk as every other march, with DV_SEGMENTED on.
override LY_EDGE1: f32 = 0.1; // where layers 1..3 begin, along the ray from the eye
override LY_EDGE2: f32 = 0.35;
override LY_EDGE3: f32 = 1.2;
const LY_LIGHT: f32 = 0.00390625; // light a unit of source area in the packed words, which hold 2^-24 to 2^16
@group(0) @binding(30) var ly_light: texture_storage_2d<rgba32uint, write>;

// Three bands in 9 bits each on one exponent (dust-layers.wgsl unpack_light).
fn ly_pack(c: vec3f) -> u32 {
  let m = max(c.x, max(c.y, c.z));
  if (!(m >= 5.9604645e-8)) { return 0u; }
  let e = clamp(i32(floor(log2(m * 1.002))), -15, 15);
  let q = min(vec3u(c * exp2(f32(8 - e)) + 0.5), vec3u(511u));
  return q.x | (q.y << 9u) | (q.z << 18u) | (min(u32(e + 15), 30u) << 27u);
}
// Depths of the column's knots (dv_knot), between the levels it crossed.
fn ly_knots() -> array<f32, 8> {
  var knots: array<f32, 8>;
  let tail_lo = select(m_start, m_cross[max(m_k, 1u) - 1u], m_k > 0u);
  let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - tail_lo, tail_lo, max(m_finish, tail_lo));
  let end = select(m_finish, tail_end, m_tail_m > 0.0);
  let ratio = dv_knot_ratio(m_tau);
  knots[0] = m_start; knots[7] = end;
  var lo_tau = 0.0; var lo_t = m_start; var j = 0u;
  for (var q = 1u; q < 7u; q++) {
    let goal = dv_knot(ratio, q);
    while (j < m_k && dv_cross_level(j) <= goal) { lo_tau = dv_cross_level(j); lo_t = m_cross[j]; j += 1u; }
    let past = j < m_k;
    let hi_tau = select(m_tau, dv_cross_level(j), past); let hi_t = select(end, m_cross[min(j, DV_CROSS - 1u)], past);
    knots[q] = mix(lo_t, hi_t, clamp((goal - lo_tau) / max(hi_tau - lo_tau, 1e-12), 0.0, 1.0));
  }
  return knots;
}
@compute @workgroup_size(16, 2, 1)
fn ly_march(@builtin(global_invocation_id) at: vec3u) {
  let gid = vec2u(at.x, at.y + band.x);
  if (any(gid >= textureDimensions(out_t))) { return; }
  let jit = dv_jitter(gid);
  let xp = vec2f(gid) * 2.0 + 2.0 * jit.yz;
  m_aim(xp, jit.x);
  sg_reset();
  sg_smooth = 0.0;
  dv_mom = vec2f(0.0); dv_glow = vec2f(0.0);
  let near = obs.reserved0.z - obs.screen_cfg.z;
  dv_ref = near;
  let edge = vec3f(LY_EDGE1, LY_EDGE2, LY_EDGE3) / m_dlen - obs.screen_cfg.z;
  for (var l = 0u; l < 3u; l++) { sg_end[l] = max(near, edge[l]); }
  sg_end[3] = 1e30;
  let far = select(1e20, ks_sphere(m_eye, m_dir, u_acc.range, near), u_acc.range.w > 0.0);
  _ = m_march(xp, near, far);
  var tau = vec4f(0.0); var light = vec4u(0u);
  for (var l = 0u; l < 4u; l++) {
    tau[l] = sg_tau[l];
    // Its light as if mixed evenly with its dust: so the mean over frames keeps it whatever the dust of one ray.
    let x = obs.k_ext_flags.xyz * sg_tau[l];
    let out = select((1.0 - exp(-min(x, vec3f(60.0)))) / max(x, vec3f(1e-4)), 1.0 - 0.5 * x, x < vec3f(1e-3));
    light[l] = ly_pack(sg_E[l] * LY_LIGHT / out);
  }
  let k = ly_knots();
  textureStore(out_a, gid, vec4f(k[0], k[1], k[2], k[3]));
  textureStore(out_b, gid, vec4f(k[4], k[5], k[6], k[7]));
  textureStore(out_t, gid, tau);
  textureStore(ly_light, gid, light);
}
