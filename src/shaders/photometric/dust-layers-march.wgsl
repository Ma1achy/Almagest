// Appended to the march (dust-volume-march.wgsl): whole rays cut at three
// distances from the eye, for the average by layers (dust-layers.wgsl). The
// same walk as every other march, with DV_SEGMENTED on.
override LY_EDGE1: f32 = 0.1; // where layers 1..3 begin, along the ray from the eye
override LY_EDGE2: f32 = 0.35;
override LY_EDGE3: f32 = 1.2;
const LY_LIGHT: f32 = 0.00390625; // light a unit of source area in the packed words, which hold 2^-24 to 2^16
// band.y = 1: a tile is a unit of the list (dust-layers-rays.wgsl): over a block of 32 x 8 texels, one ray to a cell of 2 x 4, or one of the
// eight tiles that march the block whole.
@group(2) @binding(1) var<storage, read> ly_units: array<u32>;
@group(0) @binding(30) var ly_light: texture_storage_2d<rgba32uint, write>;

// Three bands in 9 bits each on one exponent (dust-layers.wgsl unpack_light).
fn ly_pack(c: vec3f) -> u32 {
  let m = max(c.x, max(c.y, c.z));
  if (!(m >= 5.9604645e-8)) { return 0u; }
  let e = clamp(i32(floor(log2(m * 1.002))), -15, 15);
  let q = min(vec3u(c * exp2(f32(8 - e)) + 0.5), vec3u(511u));
  return q.x | (q.y << 9u) | (q.z << 18u) | (min(u32(e + 15), 30u) << 27u);
}
fn ly_two(a: f32, b: f32) -> f32 { return bitcast<f32>(pack2x16float(clamp(vec2f(a, b), vec2f(-65000.0), vec2f(65000.0)))); }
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
fn ly_march(@builtin(global_invocation_id) at: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) tiles: vec3u) {
  var gid = vec2u(at.x, at.y + band.x);
  if (band.y == 1u) {
    let r = ly_units[(tile.y + band.x / 2u) * tiles.x + tile.x];
    if (r == 0xffffffffu) { return; }
    let sub = vec2u((r >> 22u) & 1u, (r >> 23u) & 3u);
    gid = vec2u(r & 1023u, (r >> 10u) & 4095u) * vec2u(32u, 8u) + select(lid.xy * vec2u(2u, 4u) + sub, sub * vec2u(16u, 2u) + lid.xy, (r & 0x2000000u) != 0u);
  }
  if (any(gid >= textureDimensions(out_t))) { return; }
  let jit = dv_jitter(gid);
  let xp = vec2f(gid) * 2.0 + 2.0 * jit.yz;
  m_aim(xp, jit.x);
  sg_reset();
  sg_smooth = 0.0;
  dv_mom = vec2f(0.0); dv_glow = vec2f(0.0);
  m_small = l_zero(); dv_apart = vec3f(0.0); dv_apart_t = vec2f(0.0);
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
  textureStore(out_a, gid, vec4f(ly_two(k[0], k[1]), ly_two(k[2], k[3]), ly_two(k[4], k[5]), ly_two(k[6], k[7])));
  textureStore(out_b, gid, vec4f(dv_apart * LY_LIGHT, dv_apart_t.y / max(dv_apart_t.x, 1e-30)));
  textureStore(out_t, gid, tau);
  textureStore(ly_light, gid, light);
}
