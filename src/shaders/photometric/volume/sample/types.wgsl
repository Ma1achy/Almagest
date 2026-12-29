// What the sampler takes and gives: ray, cursor, span, sample, hits; the kinds of prims. Part of vt-sample.wgsl.
struct VtRay {
  o: vec3f, t0: f32,       // camera-relative origin; entry t
  d: vec3f, t1: f32,       // un-normalised direction (axial t, as live; d_len = |d|); exit t
  fp0: f32, fp_rate: f32,  // footprint(t) = fp0 + fp_rate * t (world units)
  jitter: f32, _p: f32,    // per-pixel decorrelated offset in [0, 1)
}
struct VtCursor {          // private state; fields are not part of the contract
  ray: VtRay, t: f32,
  n_inst: u32, inst: array<u32, 4>, t_in: array<f32, 4>, t_out: array<f32, 4>,
  node: array<u32, 4>, t_exit: array<f32, 4>,
  reach: f32,              // max |local origin| / |local dir| over instances (nudge scale)
}
struct VtSpan {
  t0: f32, t1: f32,
  n: u32,                         // active instances (0 = past the last system)
  sys: array<u32, 4>, node: array<u32, 4>,
  kappa_max: f32, kappa_min: f32, // smooth kappa_V bounds x Phi bounds at this footprint (per world unit)
  emis_max: f32,                  // emissivity bound, any frame band (incl. phi_max of young bins, A)
  step_dust: f32, step_star: f32, // safe steps (world units) from curvature bounds (7.3)
  level: f32,                     // fractional level read at t0
  prims: vec2u,                   // (first, count) of prims of the first instance's node
}
struct VtPhys {
  p: vec3f, sys: u32,             // sample point (camera-relative) and the dominant system
  kappa: vec4f,                   // kappa_V per sheet phase (H2, cold, warm, lifted), x Phi, x cavity
  kappa_clumped: f32, kappa_halo: f32,
  s2: f32,                        // unresolved log-density variance at this footprint (closure input; 3.5)
  phi: vec2f,                     // GAMER multiplier (diffuse, clumped)
  mass: array<vec4f, 2>,          // formed stellar mass per age bin (8; 4.4, population basis)
  mh: vec4f,                      // stellar [M/H] per bin group (A1: bins 0-3, 4, 5, 6)
  neb: vec4f,                     // j_rec H II smooth, j_rec DIG, x_ion, 12+log(O/H)
}
// prim: index into vt_prims_buf, so a shell's (log U, age, O/H) reaches neb_weight.
struct VtPrimHit { t: f32, tau_v: f32, j_rec: f32, kind: u32, prim: u32 }
struct VtPrimHits { n: u32, hit: array<VtPrimHit, 16> }

const VT_PRIM_CLOUD: u32 = 1u;
const VT_PRIM_CAVITY: u32 = 2u;
const VT_PRIM_HII: u32 = 3u;
const VT_PRIM_SUM: u32 = 5u;
// Where a region's rows are (0: it has none, and is its summed light) and how much of it is drawn from them (hii-gpu.ts, rowShares).
struct HiiSeat { row: u32, share: f32 }
fn vt_hii_seat(q: VtPrim) -> HiiSeat {
  let all = vt_tables[VT_FRAME_REGIONS];
  let i = u32(q.params.x);
  if (all.z <= 0.0) { return HiiSeat(u32(all.x) + HII_ROWS * i, 1.0); }
  let row = u32(vt_tables[u32(all.z) + i / 4u][i % 4u]);
  if (row == 0u) { return HiiSeat(0u, 0.0); }
  return HiiSeat(row, vt_hii_share((row - u32(all.x)) / HII_ROWS));
}
fn vt_hii_share(seat: u32) -> f32 {
  let all = vt_tables[VT_FRAME_REGIONS];
  return select(vt_tables[u32(all.w) + seat / 4u][seat % 4u], 1.0, all.z <= 0.0);
}
const VT_PRIM_CLUSTER: u32 = 4u;
const VT_PRIM_SHELL: u32 = 7u;
const VT_PRIM_PN: u32 = 8u;
const VT_PRIM_STUDY: u32 = 9u;
const VT_PRIM_CELLS: u32 = 10u;
