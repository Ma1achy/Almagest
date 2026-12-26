// The walk along a ray, span by span. Part of vt-sample.wgsl.
// ------------------------------------------------------------ cursor
fn vt_begin(ray: VtRay) -> VtCursor {
  var c: VtCursor;
  c.ray = ray;
  c.t = ray.t0;
  c.n_inst = 0u;
  c.reach = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, ray.o, ray.d);
    let a = max(tt.x, ray.t0);
    let b = min(tt.y, ray.t1);
    if (!(b > a)) { continue; }
    if (c.n_inst == 4u) { atomicAdd(&vt_stats.overlap_drop, 1u); continue; }
    // Insert by entry t.
    var j = c.n_inst;
    while (j > 0u) {
      if (!(c.t_in[j - 1u] > a)) { break; }
      c.inst[j] = c.inst[j - 1u]; c.t_in[j] = c.t_in[j - 1u]; c.t_out[j] = c.t_out[j - 1u];
      j -= 1u;
    }
    c.inst[j] = s; c.t_in[j] = a; c.t_out[j] = b;
    c.n_inst += 1u;
    c.reach = max(c.reach, length(vt_to_local(s, ray.o)) / max(length(vt_dir_to_local(s, ray.d)), 1e-30));
  }
  for (var k = 0u; k < 4u; k++) { c.node[k] = VT_NONE; c.t_exit[k] = -1e30; }
  return c;
}

// Past a node face by more than the rounding of the local point o + d t,
// which scales with |o| as well as t (else a face can yield a sliver span
// in the neighbour).
fn vt_nudge(t: f32, reach: f32) -> f32 { return max((abs(t) + reach) * 4e-6, 1e-9); }

// Next span front to back over every overlapping system. Empty nodes are
// skipped unless see_empty. n = 0 only past the last system.
fn vt_next(c: ptr<function, VtCursor>, see_empty: bool) -> VtSpan {
  var span: VtSpan;
  for (var it = 0; it < 256; it++) {
    let t = (*c).t + 0.0;  // a value, not a reference (the test interpreter aliases lets)
    span.t0 = t;
    span.n = 0u;
    if (t >= (*c).ray.t1) { span.t1 = (*c).ray.t1; return span; }
    var t1 = (*c).ray.t1;
    var any_ahead = false;
    var all_empty = true;
    let tq = t + vt_nudge(t, (*c).reach);
    let fp = (*c).ray.fp0 + (*c).ray.fp_rate * tq;
    for (var k = 0u; k < (*c).n_inst; k++) {
      if ((*c).t_out[k] <= t) { continue; }
      any_ahead = true;
      if ((*c).t_in[k] > t) { t1 = min(t1, (*c).t_in[k]); continue; }
      let sys = (*c).inst[k];
      let ol = vt_to_local(sys, (*c).ray.o);
      let dl = vt_dir_to_local(sys, (*c).ray.d);
      if ((*c).node[k] == VT_NONE || t >= (*c).t_exit[k]) {
        let lev = i32(floor(vt_level(fp * vt_local_per_world(sys), sys)));
        let at = vt_enter(sys, (*c).node[k], ol, dl, tq, lev);
        let n = at.node;
        (*c).node[k] = n;
        if (n == VT_NONE) {
          // Inside the AABB but outside the root grid: step a root cell.
          (*c).t_exit[k] = min((*c).t_out[k], tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30));
        } else {
          (*c).t_exit[k] = min(at.t_exit, (*c).t_out[k]);
        }
      }
      t1 = min(t1, (*c).t_exit[k]);
      let n = (*c).node[k];
      if (n == VT_NONE) { continue; }
      if (span.n == VT_MAX_OVERLAP) { atomicAdd(&vt_stats.overlap_drop, 1u); continue; }
      span.sys[span.n] = sys;
      span.node[span.n] = n;
      span.n += 1u;
      if ((vt_nodes[n].dust & VT_EMPTY) == 0u || vt_nodes[n].prims != 0u) { all_empty = false; }
    }
    span.t1 = max(t1, tq);
    (*c).t = span.t1;
    if (!any_ahead) { span.n = 0u; span.t1 = (*c).ray.t1; (*c).t = span.t1; return span; }
    // #count span_met
    if (span.n == 0u || (all_empty && !see_empty)) { continue; }
    let lw = vt_local_per_world(span.sys[0]);
    let n0 = vt_nodes[span.node[0]];
    let kb = unpack2x16float(n0.kappa);
    let cv = unpack2x16float(n0.curv);
    span.kappa_min = kb.x * lw;
    span.kappa_max = kb.y * lw * vt_afar_most(span.sys[0]);
    // #place node_bound
    span.emis_max = unpack2x16float(n0.emis).x;
    span.step_dust = cv.x / lw;
    span.step_star = cv.y / lw;
    span.level = vt_level(fp * lw, span.sys[0]);
    span.prims = vt_prim_range(span.node[0]);
    if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.spans, 1u); }
    return span;
  }
  span.t1 = (*c).t;
  return span;
}

// The spans of one ray, one after another. The walk ends for certain, also where a place on the ray is not a number, which is
// never past the end: vt_next then finds nothing in its 256 tries, again and again. A ray that is cut is counted
// (tools/ray-walk.js: which rows do that).
const VT_MAX_SPANS: u32 = 4096u;
const VT_MAX_IDLE: u32 = 16u;
struct VtWalk { spans: u32, idle: u32, done: bool }
fn vt_walk(c: ptr<function, VtCursor>, w: ptr<function, VtWalk>) -> VtSpan {
  var span: VtSpan;
  while ((*w).spans < VT_MAX_SPANS && (*w).idle < VT_MAX_IDLE) {
    span = vt_next(c, false);
    if (span.n > 0u) { (*w).spans += 1u; } else { (*w).idle += 1u; }
    if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicMax(&vt_stats.most_spans, (*w).spans); atomicMax(&vt_stats.most_idle, (*w).idle); }
    if (span.n > 0u) { return span; }
    if (span.t1 >= (*c).ray.t1) { (*w).done = true; return span; }
  }
  // #part walk_cut
  atomicAdd(&vt_stats.walk_cut, 1u);
  // #end walk_cut
  (*w).done = true;
  return span;
}
