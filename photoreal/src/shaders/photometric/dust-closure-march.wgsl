// Appended to the march (dust-volume-march.wgsl): its walks with DV_SEGMENTED
// on and the cuts at the planes of a galaxy's page (dust-closure.wgsl). As in
// the picture's own march, each tile of 16 x 2 texels goes to the kernel its
// rays ask for (ks_ray_class).
// #import ./dust-closure.wgsl
struct ClosureU {
  page: ClosurePage,  // cuts.w is 4 here: the walk always splits a ray at every join
  grid: vec4u,        // first row pair in marching order, row pairs, stride through them, points
  store: vec4f,       // x segments the page keeps (4, 2 or 1), y light scale of the store
  jitter: array<vec4f, 32>,
  tolerance: vec4f,          // x log2 of the first level of light, y stops between levels, z 1: faint rays may take longer steps
  error: array<vec4f, 24>,   // how much light a pixel may be off by at each level (gpu/display-ramp.ts)
}
@group(2) @binding(2) var<uniform> cl: ClosureU;
@group(0) @binding(12) var cl_out_dist: texture_storage_2d_array<r32uint, write>;
@group(0) @binding(30) var cl_out_seg: texture_storage_2d_array<rgba16float, write>;

fn cl_point(g: vec2u, p: u32) -> vec3f {
  var r: vec3<u32>;
  for (var d = 0u; d < 3u; d++) {
    let k = dv_blue_index(g, d);
    r[d] = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  }
  return dv_texel_jitter(cl.jitter[p].xyz, r);
}

// The walk of this pipeline, by the tile queue it serves: 0 light, 1 one disc, 2 many discs, 3 any.
override CL_WALK: u32 = 3u;
// A ray split at the joins, for tile and texel (wg, li) of the queue.
fn cl_ray_march(gid: vec2u, jit: vec3f, wg: u32, li: u32) {
  let xp = vec2f(gid) * 2.0 + 2.0 * jit.yz;
  m_aim(xp, jit.x);
  m_long = cl_long; m_guess = cl_guess;
  sg_smooth = pg.plane.w;
  let near = obs.reserved0.z - obs.screen_cfg.z;
  let o = m_eye - u_acc.at.xyz; // relative to the page's own origin
  for (var j = 0u; j < CL_K; j++) { sg_end[j] = select(max(near, cl_cut(o, m_dir, j + 1u)), 1e30, j == CL_K - 1u); }
  sg_reset();
  if (CL_WALK == 3u) { _ = m_march(xp, near, 1e20); }
  else {
    let g = ks_geom(m_eye, m_dir, m_dlen, m_jit);
    ks_begin(g);
    if (CL_WALK == 0u) { _ = ks_walk_light(g, wg, li); }
    if (CL_WALK == 1u) { _ = ks_walk1(g, 0u, wg, li); }
    if (CL_WALK == 2u) { _ = ks_walkN(g, 0u, wg, li); }
    sg_deep(g.k_term, g.term_tau);
  }
  sg_keep();
}

// How a page's faint rays are marched: one probe ray for each block of 8 x 8 texels, as wide as the block, says how much
// longer their steps may be: x that factor, y the light expected.
@group(3) @binding(0) var cl_probe_t: texture_2d<f32>;
@group(3) @binding(1) var cl_probe_out: texture_storage_2d<rgba16float, write>;
const CL_BLOCK: f32 = 8.0;
const CL_NOISE: f32 = 0.03;  // of a ray's light, from one point at the ordinary step
const CL_LONGEST: f32 = 8.0;
const CL_CLEAR: f32 = 0.16;  // optical depth from which steps stay short: the stars behind show the dust's own grain
fn cl_error(light: f32) -> f32 {
  let x = clamp((log2(max(light, 1e-37)) - cl.tolerance.x) / cl.tolerance.y, 0.0, 94.99);
  let i = u32(x);
  return mix(cl.error[i / 4u][i % 4u], cl.error[(i + 1u) / 4u][(i + 1u) % 4u], fract(x));
}
@compute @workgroup_size(8, 8)
fn cl_probe(@builtin(global_invocation_id) id: vec3u) {
  pg = cl.page;
  let at = vec2f(id.xy) * CL_BLOCK;
  if (any(at >= pg.size.xy)) { return; }
  m_wide = CL_BLOCK;
  cl_ray_march(vec2u(at + 0.5 * CL_BLOCK - 0.5), vec3f(0.5, 0.5, 0.5), 0u, 0u);
  var light = 0.0; var tau = 0.0;
  for (var j = CL_K; j > 0u; j--) { light = dv_lum(sg_E[j - 1u]) + exp(-dv_lum(obs.k_ext_flags.xyz) * sg_tau[j - 1u]) * light; tau += sg_tau[j - 1u]; }
  let shown = light * obs.flux_cfg.y / (m_dlen * m_dlen * m_dlen);
  let long = min(cl_error(shown) / max(CL_NOISE * shown, 1e-37), CL_CLEAR / max(tau, 1e-6));
  textureStore(cl_probe_out, id.xy, vec4f(clamp(long, 1.0, CL_LONGEST), log2(max(light, 1e-30)), 0.0, 0.0));
}
// The least of the block's own factor and its neighbours', and the most light: a small cloud or cluster may lie between
// probe rays.
var<private> cl_long: f32 = 1.0;
var<private> cl_guess: f32 = 1e30;
fn cl_expect(gid: vec2u) {
  if (cl.tolerance.z <= 0.0) { return; }
  let top = vec2i(ceil(pg.size.xy / CL_BLOCK)) - 1;
  var q = vec2f(CL_LONGEST, -100.0);
  for (var k = 0; k < 9; k++) {
    let x = textureLoad(cl_probe_t, clamp(vec2i(gid) / i32(CL_BLOCK) + vec2i(k % 3, k / 3) - 1, vec2i(0), top), 0).xy;
    q = vec2f(min(q.x, x.x), max(q.y, x.y));
  }
  cl_long = q.x; cl_guess = 2.0 * exp2(q.y);
}

var<private> cl_od: array<f32, 4>;
var<private> cl_E: array<vec3f, 4>;
var<private> cl_D: array<vec3f, 4>;  // the dust's depth, and that times its distance and distance squared
var<private> cl_M: array<vec2f, 4>;  // weight of the segment's depth, times that depth
// Mean over the page's points of one texel's ray. Dust is averaged as transmittance.
fn cl_mean(gid: vec2u, n: u32, wg: u32, li: u32) {
  let kv = dv_lum(obs.k_ext_flags.xyz);
  var T: array<f32, 4>;
  for (var p = 0u; p < n; p++) {
    cl_ray_march(gid, cl_point(gid, p), wg, li);
    var behind = 0.0;
    for (var q = CL_K; q > 0u; q--) {
      let j = q - 1u;
      let tr = exp(-kv * sg_tau[j]);
      cl_E[j] += sg_E[j] / f32(n);
      T[j] += tr / f32(n);
      cl_D[j] += vec3f(sg_tau[j], sg_lie[j]);
      let V = sg_V[j] + tr * behind;
      // Dust and clusters by the contrast they show squared, smooth light by a little of its own.
      let w = V * (V * sg_q0[j] - 2.0 * sg_q1[j]) + sg_q2[j] + sg_smooth * sg_smooth * sg_me[j].x * sg_me[j];
      cl_M[j] += select(vec2f(0.0), w, w.x > 0.0);
      behind = dv_lum(sg_E[j]) + tr * behind;
    }
  }
  for (var j = 0u; j < CL_K; j++) { cl_od[j] = max(0.0, -log(max(T[j], 1e-30)) / kv); }
}
// Segment b behind segment a, as one in a's place.
fn cl_join(a: u32, b: u32) {
  let tr = exp(-obs.k_ext_flags.xyz * cl_od[a]); let t = dv_lum(tr);
  cl_E[a] += tr * cl_E[b]; cl_M[a] += t * t * cl_M[b]; cl_od[a] += cl_od[b]; cl_D[a] += cl_D[b];
}

// Texel of the page at place `at` among the rows marched this frame (closure.ts framePlan): a stride coprime to the number
// of row pairs spreads each frame's over the page's height. False: there is none.
var<private> cl_gid: vec2u;
fn cl_texel(at: vec2u) -> bool {
  pg = cl.page;
  let q = cl.grid.x + at.y / 2u;
  cl_gid = vec2u(at.x, 2u * ((q * cl.grid.z) % cl.grid.y) + (at.y & 1u));
  return q < cl.grid.y && all(vec2f(cl_gid) < pg.size.xy);
}
// The kernel of each tile: what the most demanding of its rays asks for. One that meets nothing goes with the light ones, which clear it.
@compute @workgroup_size(16, 2, 1)
fn cl_classify(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) wg_id: vec3u, @builtin(local_invocation_index) li: u32) {
  let gx = (band.w + 15u) / 16u;
  if (all(wg_id.xy == vec2u(0u)) && li == 0u) { ks.pad[0] = gx * ((band.y + 1u) / 2u); ks.pad[1] = band.z; }
  var cls = 0u;
  if (id.y < band.y && cl_texel(vec2u(id.x, id.y + band.x))) {
    cls = 1u;
    for (var p = 0u; p < cl.grid.w; p++) {
      let jit = cl_point(cl_gid, p);
      m_aim(vec2f(cl_gid) * 2.0 + 2.0 * jit.yz, jit.x);
      cls = max(cls, ks_ray_class(ks_geom(m_eye, m_dir, m_dlen, m_jit)));
    }
  }
  ks_wg_cls[li] = cls;
  workgroupBarrier();
  if (li == 0u) {
    var m = 0u;
    for (var i = 0u; i < 32u; i++) { m = max(m, ks_wg_cls[i]); }
    ks.data[wg_id.y * gx + wg_id.x] = m;
  }
}
// The rays of one tile of queue CL_WALK, for the page's own camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_build(@builtin(workgroup_id) wg_id: vec3u, @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) li: u32) {
  let row = ks_tile_gid(CL_WALK, wg_id.x, lid.xy);
  if (row.y >= band.x + band.y || !cl_texel(row)) { return; }
  let gid = cl_gid;
  cl_expect(gid);
  cl_mean(gid, cl.grid.w, wg_id.x, li);
  let n = u32(cl.store.x);
  if (n < 4u) { cl_join(0u, 1u); cl_join(2u, 3u); cl_E[1] = cl_E[2]; cl_M[1] = cl_M[2]; cl_od[1] = cl_od[2]; cl_D[1] = cl_D[2]; }
  if (n < 2u) { cl_join(0u, 1u); }
  let at = gid + vec2u(pg.block.xy); let z = u32(pg.block.z);
  for (var j = 0u; j < n; j++) {
    // A weight lost to rounding must not send the reader outside the content.
    let s = select(1e30, clamp(cl_M[j].y / max(cl_M[j].x, 1e-30), pg.lim.x, pg.lim.y), cl_M[j].x > 0.0);
    textureStore(cl_out_seg, at, z + j, vec4f(cl_E[j] * cl.store.y, cl_od[j]));
    let mid = cl_D[j].y / max(cl_D[j].x, 1e-30);
    textureStore(cl_out_dist, at, z + j, vec4u(cl_pack(s, mid, sqrt(max(cl_D[j].z / max(cl_D[j].x, 1e-30) - mid * mid, 0.0))), 0u, 0u, 0u));
  }
}
