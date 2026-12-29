// What a ray can meet of a node's prims. Part of vt-sample.wgsl; the lists: photometric/volume/prim-cells.ts, whose cellWalk is this walk.
// A node is some hundred pixels wide where it is read, and every ray through it would try all of its prims, once for the glow, once for the regions, once
// for clouds' gas. Its box is cut into cells with a list each. One walk through them collects what is within reach, and those three read that.
// A prim is taken in the cell where the ray passes nearest to its centre, so it comes once; and they stand in the order of the node's list.
const VT_CELLS: i32 = 8;
const VT_NEAR: u32 = 64u;
var<private> vt_near_at: array<u32, 64>;
// By galaxy of the span: its first and how many. Whole: they are the node's own list, not vt_near_at.
var<private> vt_near_run: array<vec2u, 4>;
var<private> vt_near_whole: u32;
fn vt_near_n(k: u32) -> u32 { return vt_near_run[k].y; }
fn vt_near(k: u32, i: u32) -> u32 {
  let j = vt_near_run[k].x + i;
  if ((vt_near_whole & (1u << k)) != 0u) { return j; }
  return vt_near_at[j];
}
fn vt_cell_word(at: u32) -> u32 { return u32(vt_tables[at / 4u][at % 4u]); }
// Collect for one node into place k, after the first `held` of vt_near_at: o, d in its galaxy's units, fp the widest pixel there. Returns how many are held
// then. Where the lists do not hold (none, wider pixels than they were made for, more than there is room for) the whole list stands.
fn vt_near_node(k: u32, n: u32, held: u32, o: vec3f, d: vec3f, t0: f32, t1: f32, fp: f32) -> u32 {
  let pr = vt_prim_range(n);
  vt_near_run[k] = pr;
  vt_near_whole |= 1u << k;
  if (pr.y == 0u) { return held; }
  let last = vt_prims_buf[pr.x + pr.y - 1u];
  if ((last.kind_flags & 0xFFu) != VT_PRIM_CELLS) { return held; }
  vt_near_run[k].y = pr.y - 1u;
  let node = vt_nodes[n];
  let e = vt_edge(vt_node_level(node));
  let widest = e / f32(VT_INTERIOR);
  if (fp > widest) { return held; }
  let dd = max(dot(d, d), 1e-30);
  let c = e / f32(VT_CELLS);
  let lo = vt_box_lo(node);
  let base = u32(last.params.x);
  let lists = base + u32(VT_CELLS * VT_CELLS * VT_CELLS) + 1u;
  let step = select(vec3i(-1), vec3i(1), d >= vec3f(0.0));
  let still = abs(d) < vec3f(1e-30);
  var cell = clamp(vec3i(floor((o - lo + d * t0) / c)), vec3i(0), vec3i(VT_CELLS - 1));
  var count = held;
  var ta = t0;
  for (var it = 0; it < 3 * VT_CELLS; it++) {
    let far = select((lo + c * vec3f(cell + max(step, vec3i(0))) - o) / select(d, vec3f(1e-30), still), vec3f(1e30), still);
    let axis = select(select(2u, 1u, far.y <= far.z), 0u, far.x <= far.y && far.x <= far.z);
    let next = cell[axis] + step[axis];
    let end = far[axis] >= t1 || next < 0 || next >= VT_CELLS;
    let tb = select(max(far[axis], ta), t1, end);
    let at = base + u32(cell.x + VT_CELLS * (cell.y + VT_CELLS * cell.z));
    let to = vt_cell_word(at + 1u);
    for (var j = vt_cell_word(at); j < to; j++) {
      let i = vt_cell_word(lists + j);
      let q = vt_prims_buf[i];
      let oc = o - q.centre;
      let near = clamp(-dot(oc, d) / dd, t0, t1);
      if (near < ta || (near >= tb && !end)) { continue; }
      let kind = q.kind_flags & 0xFFu;
      // These carry how far they reach; a little more, for the rounding of the centre.
      if (kind == VT_PRIM_HII || kind == VT_PRIM_SHELL || kind == VT_PRIM_SUM) {
        let by = oc + near * d;
        var reach = q.params.z;
        // A region's light spreads over pixels, past its attach radius.
        if (kind == VT_PRIM_HII) { reach = max(reach, sqrt(30.0 * (max(q.params2.x, q.params2.y) + 0.25 * widest * widest))); }
        let r = 1.0001 * reach + 1e-5 * e;
        if (dot(by, by) > r * r) { continue; }
      }
      if (count >= VT_NEAR) { return held; }
      // In the order of the node's list: lights that share an entry of the glow (vt_glow_add) add up the same way as from the whole list.
      var place = count;
      while (place > held) {
        let before: u32 = vt_near_at[place - 1u];
        if (before <= i) { break; }
        vt_near_at[place] = before;
        place -= 1u;
      }
      vt_near_at[place] = i;
      count += 1u;
    }
    if (end) { break; }
    cell[axis] = next;
    ta = tb;
  }
  vt_near_run[k] = vec2u(held, count - held);
  vt_near_whole &= ~(1u << k);
  return count;
}
// Collect for this span.
fn vt_near_begin(s: VtSpan, ray: VtRay) {
  vt_near_whole = 0u;
  var n = 0u;
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    let fp = (ray.fp0 + ray.fp_rate * max(s.t1, 0.0)) * vt_local_per_world(sys);
    n = vt_near_node(k, s.node[k], n, vt_to_local(sys, ray.o), vt_dir_to_local(sys, ray.d), s.t0, s.t1, fp);
  }
}
