// What the split kernels share: their buffer, the fade of the noise, the test against prims, the output. Part of dust-volume-march.wgsl.
// ------------------------------------------------------------ kernel-split 2D-ordered tile march
// Splits 16x2 screen tiles by work (0=light/thin/halo, 1=single-system prim-free
// dense, 2=multi-system prim-free dense, 3=prim/cavity/cluster) using a single
// classification pass + deterministic 2D-ordered tile scan + indirect dispatches.
// Every SIMDgroup stays an intact 16x2 screen tile in exact 2D screen order.
// m_cross[24] is spilled to Tile-SoA storage (3 KB/tile L1-resident) and knots[8]
// is computed scalar-by-scalar, eliminating all dynamically-indexed local arrays
// from ks_dense1. Uses the exact same physics functions.

struct KsWork {
  cnt: array<atomic<u32>, 4>,
  num: array<u32, 4>,         // 0=light, 1=dense1, 2=denseN, 3=prim (tile counts)
  pad: array<u32, 8>,         // pad[0] = n_tiles, pad[1] = tile_stride
  data: array<u32>,
}
@group(2) @binding(1) var<storage, read_write> ks: KsWork;

// ks.data layout (band.z = tile_stride):
//   0 * band.z .. 1 * band.z - 1 : per-tile class (0=skip, 1=light, 2=dense1, 3=denseN, 4=prim)
//   1 * band.z .. 5 * band.z - 1 : 4 deterministic 2D-ordered tile queues (tile_id)
//   5 * band.z ..                : Tile-SoA m_cross[24] scratch (768 u32 per active tile)
// 773 * band.z ..                : per-tile noise fade depths (KS_FADE u32 per tile_id, ks_fade)
// 778 * band.z ..                : units of a sparse march (ks_gid)
fn ks_cross_r(tile_wg: u32, li: u32, k: u32) -> f32 {
  return bitcast<f32>(ks.data[5u * band.z + tile_wg * 768u + k * 32u + li]);
}
fn ks_cross_w(tile_wg: u32, li: u32, k: u32, val: f32) {
  ks.data[5u * band.z + tile_wg * 768u + k * 32u + li] = bitcast<u32>(val);
}

// Where the dust still ahead of a ray can no longer change the picture in any
// drawn band, neither by what it hides nor by its own glow, its density noise
// fades to its mean (1), which conserves dust mass, and the samplers skip it.
// Largest change allowed, as a fraction of the light arriving from there on.
const KS_FAR_EPS: f32 = 0.01;
// Fade depths are kept for transmittances exp(-i * KS_FAR_W), i = 0..4; the
// last is KS_FAR_EPS itself, below which anything ahead is far.
const KS_FADE: u32 = 5u;
const KS_FAR_W: f32 = 1.1512925;
// The fade on this ray given its dust so far: x = depth at which the noise is
// still whole, y = depth beyond which it is gone (error KS_FAR_EPS; at x it
// would be exp(KS_FAR_W), 3.2 times that). Continuous in the column. Read once
// a node: a stale value only keeps noise longer.
fn ks_fade(tile_id: u32) -> vec2f {
  // #place noise_fade
  let l = min(occ_k * m_tau / KS_FAR_W, f32(KS_FADE - 1u));
  let i = u32(l);
  let b = 773u * band.z + tile_id * KS_FADE;
  let s0 = bitcast<f32>(ks.data[b + i]);
  let s1 = bitcast<f32>(ks.data[b + min(i + 1u, KS_FADE - 1u)]);
  let s2 = bitcast<f32>(ks.data[b + min(i + 2u, KS_FADE - 1u)]);
  let f = l - f32(i);
  return vec2f(mix(s1, s2, f), mix(s0, s1, f));
}
// Share of the noise kept at t.
fn ks_noise(fade: vec2f, t: f32) -> f32 { return clamp((fade.y - t) / max(fade.y - fade.x, 1e-6), 0.0, 1.0); }
// Steps lengthen up to this many times where the noise is gone: nothing the dust
// does there shows. Light from gas (its share of the light at the last step)
// holds them back, and the sheet's own limit (vert) always applies.
// Held at 1: longer steps also thin the starlight samples, which draws faint
// bands in smooth near-infrared sky.
const KS_FAR_STEP: f32 = 1.0;
fn ks_far_step(fade: vec2f, t: f32, gas: f32) -> f32 {
  return mix(KS_FAR_STEP, 1.0, max(ks_noise(fade, t), gas));
}
fn ks_gas_share(gas: Light, stars: Light) -> f32 { return l_hi(l_share(gas, gas + stars)); }
fn ks_tile_id(q: u32, wg_x: u32) -> u32 { return ks.data[(1u + q) * band.z + wg_x]; }

var<workgroup> ks_wg_cls: array<u32, 32>;

struct KsGeom {
  eye: vec3f,
  dir: vec3f,
  d_len: f32,
  jit_x: f32,
  near: f32,
  fp0: f32,
  fp_rate: f32,
  stars_on: bool,
  k_term: f32,
  term_tau: f32,
}

fn ks_ray_geom_basic(gid: vec2<u32>) -> KsGeom {
  let jit = dv_jitter(gid);
  let ray = pixel_ray(vec2f(gid) * 2.0 + 2.0 * jit.yz);
  // #flow fl_d = ray.slope;
  let shift = obs.screen_cfg.z;
  let near = obs.reserved0.z - shift;
  let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
  let k_term = dv_termination_rate(l_ext_least(), column);
  let term_tau = dv_termination_tau();
  let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
  let pix = 2.0 / obs.reserved0.y;
  let fp_rate = ray.d_len * pix;
  return KsGeom(ray.eye, ray.dir, ray.d_len, jit.x, near, shift * fp_rate, fp_rate, stars_on, k_term, term_tau);
}

fn ks_ray_geom(gid: vec2<u32>) -> KsGeom {
  let g = ks_ray_geom_basic(gid);
  let jit = dv_jitter(gid);
  let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
  let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
  dv_froxel_aim(vec2f(xp, yp));
  dv_ref = g.near;
  occ_k = g.k_term;
  m_eye = g.eye;
  m_dir = g.dir;
  m_k = 0u;
  dv_cross_begin();
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_smooth = 0.0;
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
  dv_mom = vec3f(0.0);
  m_cursor = 1e20;
  m_far = -1e20;
  for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
    let c = star_chord(i, g.eye, g.dir);
    let t0 = max(g.near, c.x);
    if (c.y > t0) { m_cursor = min(m_cursor, t0); m_far = max(m_far, c.y); }
  }
  if (!g.stars_on) { m_cursor = m_far; }
  return g;
}

// Exact conservative ray-vs-prim test for classification (zero false negatives).
// Checks cavity cylinder (2*a + shell) and exact ellipsoid qq <= 30 for clouds/clusters.
fn ks_node_hits_prim(node_idx: u32, ol: vec3f, dl: vec3f, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32) -> bool {
  if (vt_nodes[node_idx].prims == 0u) { return false; }
  vt_near_whole = 0u;
  _ = vt_near_node(0u, node_idx, 0u, ol, dl, t0, t1, (fp0 + fp_rate * max(t1, 0.0)) * lw);
  let count = vt_near_n(0u);
  for (var i = 0u; i < count; i++) {
    let q = vt_prims_buf[vt_near(0u, i)];
    let kind = q.kind_flags & 0xFFu;
    // #flow if (kind == VT_PRIM_FLOW) { if (fl_crosses(u32(q.params.x), t0, t1)) { return true; } continue; }
    if (kind == VT_PRIM_CAVITY) {
      let r = 2.0 * q.params.x + max(q.params.w, 0.0);
      let oc = ol.xy - q.centre.xy;
      let vv = dot(dl.xy, dl.xy);
      let ts = clamp(-dot(oc, dl.xy) / max(vv, 1e-30), t0, t1);
      let d = oc + dl.xy * ts;
      if (dot(d, d) <= r * r) { return true; }
      continue;
    }
    if (kind == VT_PRIM_SUM) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      if (dot(near, near) <= 30.0 * (max(q.params.x, q.params.y) + 0.25 * fp * fp)) { return true; }
      continue;
    }
    if (kind == VT_PRIM_HII) {
      let row = vt_hii_seat(q).row;
      if (row == 0u) {
        let away = ol - q.centre + clamp(-dot(ol - q.centre, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl;
        let wide = (fp0 + fp_rate * max(t1, 0.0)) * lw;
        if (dot(away, away) <= 30.0 * (max(q.params2.x, q.params2.y) + 0.25 * wide * wide)) { return true; }
        continue;
      }
      let g = vt_tables[row];
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      let rl = g.x / q.params.y;
      let core = VT_YOUNG_PC / q.params.y;
      let reach = select(5.5 * sqrt(max(0.2 * rl * rl, core * core) + 0.25 * fp * fp), max(5.5 * 0.45 * rl, hii_reach(row) / q.params.y), vt_tables[row + HII_MAP].z > 0.0 && rl > 3.0 * fp);
      // Gas drawn into a cloud is read by the walk that knows the clouds.
      let lim = select(min(reach, q.params.z), q.params.z, vt_tables[row + HII_GIANT_GAS].x <= 0.0 && vt_tables[row + HII_GIANT_GAS].y > 0.0);
      if (dot(near, near) <= lim * lim) { return true; }
      continue;
    }
    // #place prim_near
    if (kind == VT_PRIM_SHELL || kind == VT_PRIM_PN) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      var lim2 = q.params.z * q.params.z + 7.5 * fp * fp;
      if (kind == VT_PRIM_SHELL) { lim2 = rm_reach2(q, fp); }
      if (dot(near, near) <= lim2) { return true; }
      continue;
    }
    if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let wq = u0 + ts * v;
    // A cloud is a screen at closest approach; a cluster shines along its chord.
    let qq = dot(wq, wq) * select(1.0, vt_glow_soft(m, (fp0 + fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
    if (qq > 30.0) { continue; }
    let reach = select(0.0, sqrt(30.0 - qq) / sqrt(vv), kind == VT_PRIM_CLUSTER);
    if (ts + reach >= t0 && ts - reach < t1) { return true; }
  }
  return false;
}

// Interval accumulator writing m_cross directly to Tile-SoA ks.data (zero m_cross[24] in regs).
fn ks_interval(tile_wg: u32, li: u32, a: f32, b: f32, dtau: f32, add: Light, tm: f32) {
  let k_ext = l_ext();
  if (dtau > 0.0) {
    let step_t = l_attn(k_ext, dtau, 60.0);
    if (l_any(add)) {
      let phi = l_self(k_ext, dtau, step_t);
      let e = l_mul(l_mul(m_trans, phi), add);
      m_emis += e;
      dv_moment(e, tm);
    }
    m_trans = l_mul(m_trans, step_t);
  } else {
    if (l_any(add)) {
      let e = l_mul(m_trans, add);
      m_emis += e;
      dv_moment(e, tm);
    }
    return;
  }
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = a; }
  let k0 = m_k;
  var last_cx = 0.0;
  while (m_k < DV_CROSS && next >= m_threshold) {
    let f = (m_threshold - m_tau) / max(dtau, 1e-12);
    last_cx = a + f * (b - a);
    ks_cross_w(tile_wg, li, m_k, last_cx);
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * 0.5 * (last_cx + b);
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * 0.5 * (a + b);
  }
  m_finish = b;
  m_tau = next;
}

fn ks_hidden(gid: vec2<u32>) -> bool {
  if (u_acc.hidden[0].w <= 0.0) { return false; }
  let d = normalize(pixel_ray(vec2f(gid) * 2.0 + 1.0).dir);
  let b = u_acc.hidden[1];
  return dot(d, u_acc.hidden[0].xyz) > u_acc.hidden[0].w || (b.w > 0.0 && dot(d, b.xyz) > b.w);
}

fn ks_write_empty(gid: vec2<u32>) {
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  var ot = vec4f(0.0);
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(last_frame, vec2<i32>(gid), 2, 0);
    if ((1.0 - w) * pt.x > 0.0) {
      ka = textureLoad(last_frame, vec2<i32>(gid), 0, 0);
      kb = textureLoad(last_frame, vec2<i32>(gid), 1, 0);
    }
    ot = pt * (1.0 - w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  l_store(vec2<i32>(gid), ot, l_zero());
  textureStore(out_d, vec2<i32>(gid), vec4f(0.0));
}

fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {
  let deep = 11.0 / max(g.k_term, 1e-12);
  if (g.k_term * m_tau > g.term_tau && m_tau < deep) {
    let k0 = m_k;
    while (m_k < DV_CROSS && deep >= m_threshold) {
      ks_cross_w(tile_wg, li, m_k, m_finish);
      m_k += 1u;
      m_threshold = dv_cross_level(m_k);
    }
    if (m_k > k0) {
      m_tail_m = deep - dv_cross_level(m_k - 1u);
      m_tail_c = m_tail_m * m_finish;
    } else {
      m_tail_m += deep - m_tau;
      m_tail_c += (deep - m_tau) * m_finish;
    }
    m_tau = deep;
  }
  if (steps >= DV_MAX_STEPS) { atomicAdd(&vt_stats.step_cut, 1u); }
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.rays, 1u); atomicAdd(&vt_stats.steps, steps); }
  let emis_scale = obs.flux_cfg.y / (g.d_len * g.d_len * g.d_len);
  m_emis *= emis_scale;
  let last_cx = select(m_start, ks_cross_r(tile_wg, li, max(m_k, 1u) - 1u), m_k > 0u);
  let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - last_cx, last_cx, max(m_finish, last_cx));
  let end = select(m_finish, tail_end, m_tail_m > 0.0);
  let tau = m_tau;
  // Single forward pass over spilled m_cross (<= 24 loads total, zero knots[8] array).
  var ka = vec4f(m_start, 0.0, 0.0, 0.0);
  var kb = vec4f(0.0, 0.0, 0.0, end);
  var q = 1u;
  let ratio = dv_knot_ratio(tau);
  var lo_tau = 0.0;
  var lo_t = m_start;
  for (var j = 0u; j < m_k && q < 7u; j++) {
    let lv = dv_cross_level(j);
    let cx = ks_cross_r(tile_wg, li, j);
    while (q < 7u && lv > dv_knot(ratio, q)) {
      let kv = mix(lo_t, cx, clamp((dv_knot(ratio, q) - lo_tau) / max(lv - lo_tau, 1e-12), 0.0, 1.0));
      if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
      q += 1u;
    }
    lo_tau = lv;
    lo_t = cx;
  }
  while (q < 7u) {
    let kv = mix(lo_t, end, clamp((dv_knot(ratio, q) - lo_tau) / max(tau - lo_tau, 1e-12), 0.0, 1.0));
    if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
    q += 1u;
  }
  var ot = vec4f(tau, l_show(m_emis));
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = dv_lum(l_show(m_emis));
    ot = vec4f(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(last_frame, vec2<i32>(gid), 2, 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(last_frame, vec2<i32>(gid), 0, 0), ka, wk);
      kb = mix(textureLoad(last_frame, vec2<i32>(gid), 1, 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  l_store(vec2<i32>(gid), ot, m_emis);
  let m = dv_mom.yz / max(dv_mom.x, 1e-30);
  let sd = sqrt(max(m.y - m.x * m.x, 0.0));
  textureStore(out_d, vec2<i32>(gid), select(vec4f(0.0), vec4f(dv_ref + m.x, sd, dv_mom.x * emis_scale, 0.0), dv_mom.x > 0.0));
}

// The texel of a tile's ray. A unit of a sparse march (march-allot.wgsl) spreads its rays over a block of 32 x 8 texels, one to a cell of
// 2 x 4, or is one of the eight tiles that march the block whole. A unit that nobody took lies outside every picture.
fn ks_gid(tile_id: u32, lid: vec2<u32>) -> vec2<u32> {
  let gx = (band.w + 15u) / 16u;
  if (u_acc.part.w == 0.0) {
    let ty = tile_id / gx;
    return vec2<u32>((tile_id - ty * gx) * 16u + lid.x, ty * 2u + lid.y + band.x);
  }
  let r = ks.data[778u * band.z + band.x / 2u * gx + tile_id];
  if (r == 0xffffffffu) { return vec2<u32>(0xffffffu); }
  let corner = vec2<u32>((r & 1023u) * 32u, ((r >> 10u) & 4095u) * 8u);
  let sub = (r >> 22u) & 7u;
  if ((r & 0x2000000u) != 0u) { return corner + vec2<u32>((sub & 1u) * 16u, (sub >> 1u) * 2u) + lid; }
  return corner + lid * vec2<u32>(2u, 4u) + vec2<u32>(sub & 1u, sub >> 1u);
}
fn ks_tile_gid(q: u32, wg_x: u32, lid: vec2<u32>) -> vec2<u32> { return ks_gid(ks_tile_id(q, wg_x), lid); }
// Is there no such ray in these rows of the march?
fn ks_outside(gid: vec2<u32>, dims: vec2<u32>) -> bool {
  return any(gid >= dims) || (u_acc.part.w == 0.0 && (gid.x >= band.w || gid.y >= band.x + band.y));
}
