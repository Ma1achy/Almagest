// The stored sum of all regions as the march reads it (docs/objects/nebulae.md section 10; made by hii-sum-fill.wgsl, where
// the channels are). A step reads one place however many regions meet there. What is finer than a cell is live: the
// clumps of the dust fold the front (vt_lag) and stay neutral inside it, and the edge is integrated over the step.
// A node carries two slots, the set in use and the next one; vt_frame.pix.z fades from one to the other, all at once.
// Layers of fine cells (hii-sum.ts, GRID[2] * STORED), bricks a row and a column of them, and of the half-size ones (GRID2).
const HS_DEEP: u32 = 432u;
const HS_GRID: vec2u = vec2u(16u, 8u);
const HS_GRID2: vec2u = vec2u(28u, 14u);
struct SumKnot { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, ok: bool }
struct SumCell { slot: u32, lo: vec3f, edge: f32 }
var<private> hs_on: bool = false;
var<private> hs_sys: u32 = 0u;
var<private> hs_page: u32 = 0u;
var<private> hs_o: vec3f;                       // the ray in the system's units, t as the march's
var<private> hs_d: vec3f;
var<private> hs_pc: f32 = 1.0;
var<private> hs_t: vec2f;                       // where on this span any stored region reaches
var<private> hs_box: vec4f;                     // the smallest node looked at last, and what it holds
var<private> hs_has: array<SumCell, 2>;
var<private> hs_top: array<SumCell, 2>;         // what the span's own node inherits from above
var<private> hs_held: bool = false;
var<private> hs_was: array<SumKnot, 2>;

fn hs_take(n: VtNode, c: ptr<function, array<SumCell, 2>>) {
  let e = vt_edge(vt_node_level(n));
  let lo = vec3f(n.cell.xyz) * e;
  if (n.sum.x != 0u) { (*c)[0] = SumCell(n.sum.x, lo, e); }
  if (n.sum.y != 0u) { (*c)[1] = SumCell(n.sum.y, lo, e); }
}
// Called once a span: the regions' reach there comes from hii_begin.
fn hs_begin(sys: u32, page: u32, ray: VtRay, pc: f32) {
  hs_on = true; hs_sys = sys; hs_page = page; hs_pc = pc; hs_held = false;
  hs_o = vt_to_local(sys, ray.o);
  hs_d = vt_dir_to_local(sys, ray.d);
  hs_box = vec4f(0.0, 0.0, 0.0, -1.0);
  var top = array<SumCell, 2>(SumCell(0u, vec3f(0.0), 1.0), SumCell(0u, vec3f(0.0), 1.0));
  var up = vt_node_parent(vt_nodes[page]);
  for (var i = 0; i < 24 && up != VT_NO_PARENT; i++) {
    let n = vt_nodes[up];
    let e = vt_edge(vt_node_level(n));
    let lo = vec3f(n.cell.xyz) * e;
    if (top[0].slot == 0u && n.sum.x != 0u) { top[0] = SumCell(n.sum.x, lo, e); }
    if (top[1].slot == 0u && n.sum.y != 0u) { top[1] = SumCell(n.sum.y, lo, e); }
    up = vt_node_parent(n);
  }
  hs_top = top;
}
fn hs_find(p: vec3f) {
  if (hs_box.w > 0.0 && all(p >= hs_box.xyz) && all(p < hs_box.xyz + hs_box.w)) { return; }
  var c = hs_top;
  var at = hs_page;
  for (var i = 0; i < 24; i++) {
    let n = vt_nodes[at];
    hs_take(n, &c);
    let e = vt_edge(vt_node_level(n));
    let lo = vec3f(n.cell.xyz) * e;
    hs_box = vec4f(lo, e);
    if ((n.sum.w & 1u) == 0u) { break; }
    let kids = select(n.sum.z, n.child, n.child != 0u);
    if (kids == 0u) { break; }
    let o = vec3u(p >= lo + 0.5 * e);
    at = kids + o.x + 2u * o.y + 4u * o.z;
  }
  hs_has = c;
}
fn hs_read(c: SumCell, p: vec3f) -> SumKnot {
  if (c.slot == 0u) { return SumKnot(vec4f(-1e4, -32.0, -20.0, -20.0), vec4f(0.0), vec4f(0.0, 0.0, 0.0, -32.0), vec4f(0.0), vec4f(0.0), false); }
  let dims = vec3f(textureDimensions(t_tiles));
  let s = c.slot - 1u;
  let x = clamp((p - c.lo) / c.edge, vec3f(0.0), vec3f(1.0)) * VT_INTERIOR;
  let g = HS_GRID;
  let q = vec3f(vec3u(s % g.x, (s / g.x) % g.y, s / (g.x * g.y)) * 18u + vec3u(0u, 0u, VT_TILES_SUM)) + 1.0 + x;
  // The half-size cells lie behind all the fine ones.
  let g2 = HS_GRID2;
  let r = vec3f(vec3u(s % g2.x, (s / g2.x) % g2.y, s / (g2.x * g2.y)) * vec3u(10u, 10u, 40u) + vec3u(0u, 0u, VT_TILES_SUM + HS_DEEP)) + 1.0 + 0.5 * x;
  let z = vec3f(0.0, 0.0, 10.0);
  return SumKnot(textureSampleLevel(t_tiles, s_vt, q / dims, 0.0), textureSampleLevel(t_tiles, s_vt, r / dims, 0.0),
    textureSampleLevel(t_tiles, s_vt, (r + z) / dims, 0.0), textureSampleLevel(t_tiles, s_vt, (r + 2.0 * z) / dims, 0.0),
    textureSampleLevel(t_tiles, s_vt, (r + 3.0 * z) / dims, 0.0), true);
}
fn hs_edge_int(d: f32, a: f32) -> f32 { return select(d + 0.5 * a * exp(-min(d / a, 80.0)), 0.5 * a * exp(max(d / a, -80.0)), d < 0.0); }
fn hs_edge_mean(d0: f32, d1: f32, a: f32) -> f32 {
  let m = 0.5 * (d0 + d1);
  if (abs(d1 - d0) < 0.05 * a) { return select(1.0 - 0.5 * exp(-min(m / a, 80.0)), 0.5 * exp(max(m / a, -80.0)), m < 0.0); }
  return (hs_edge_int(d1, a) - hs_edge_int(d0, a)) / (d1 - d0);
}
fn hs_shift(front: f32, lag: f32) -> f32 { return front * (exp(clamp(-0.5 * lag / max(front, 1e-3), -0.7, 0.35)) - 1.0); }

// One slot's share of a step: A and B the reads at its ends.
fn hs_piece(A: SumKnot, B: SumKnot, ds: f32, foot: f32, per_world: f32, kd_pc: f32, was: f32, now: f32) -> HiiLight {
  var o = HiiLight(l_zero(), 0.0, 1.0, l_zero());
  if (!A.ok || !B.ok) { return o; }
  let a = 0.5 * (A.a + B.a);
  let b = 0.5 * (A.b + B.b);
  let c = 0.5 * (A.c + B.c);
  let d = 0.5 * (A.d + B.d);
  let front = exp(d.w);
  let soft = sqrt(exp(2.0 * b.w) + foot * foot / 12.0);
  let d0 = A.a.x + hs_shift(front, was);
  let d1 = B.a.x + hs_shift(front, now);
  let edge = clamp(hs_edge_mean(d0, d1, soft), 0.0, 1.0);
  let cloud = hii_dust * exp(a.w);
  let win = 0.5 * (A.e.x + B.e.x);
  // Gas far denser than the light can hold stays neutral.
  let here = kd_pc + cloud;
  let y = here / (1.6 * here / max(hii_x, 1e-3) + 4.0 * exp(d.z) + 1e-20);
  let ion = 1.0 / (1.0 + y * y * y * y);
  let glow = exp(a.y) * edge * ion * hii_clumps(vt_phi, vt_phi_fp * hs_pc, front, vt_tables[vt_sys_row + VT_SYS_FIELD_PHASE].w > 0.5);
  o.add = (l_nebula(0u) * b.x + l_nebula(1u) + l_nebula(2u) * b.y) * (glow * ds * per_world * per_world);
  let inside = clamp(win * ion * edge, 0.0, 1.0);
  let W = max(exp(b.z), soft);
  let x0 = exp(max(min(d0, 0.0) / W, -60.0));
  let x1 = exp(max(min(d1, 0.0) / W, -60.0));
  let dd = d1 - d0;
  var wall = select(0.0, exp(max(0.5 * (d0 + d1) / W, -60.0)), d0 + d1 < 0.0);
  if (abs(dd) > 0.02 * W) { wall = W * (x1 - x0) / dd; }
  wall *= exp(a.z) * min(hii_x, 8.0);
  o.keep = max(1.0 - inside, 1e-4);
  o.dust = ds * (cloud * o.keep + wall + d.y * sqrt(glow));
  // Gas past the front is taken as dense all the way as it is here: the stored way has the clouds at their mean.
  let through = max(d.x + max(-0.5 * (d0 + d1), 0.0) * (kd_pc * o.keep + cloud - exp(a.w)), 0.0);
  let one = min(length(c.xyz), 1.0);
  let mu = -dot(c.xyz / max(one, 1e-4), normalize(hs_d));
  let phase = l_mix(l_attn(l_ext(), 0.0, 60.0), l_phase(mu), one);
  // The stored light is already dimmed in V: the other bands by their difference.
  let k3 = l_ext();
  let dim = l_attn(k3, through, 60.0) * exp(min(d.x, 40.0));
  let flux = l_mul(l_mul(phase, dim), l_nebula(3u) + l_nebula(1u) * (0.5 * (A.e.y + B.e.y))) * (exp(c.w) * per_world * per_world / 12.566371);
  o.sca = l_mul(flux, l_mul(k3, l_albedo())) * (o.dust + kd_pc * o.keep * ds);
  return o;
}
fn hs_both(p: vec3f) -> array<SumKnot, 2> {
  hs_find(p);
  let a = hs_read(hs_has[0], p);
  if (hs_has[1].slot == hs_has[0].slot || vt_frame.pix.z <= 0.0) { return array<SumKnot, 2>(a, a); }
  return array<SumKnot, 2>(a, hs_read(hs_has[1], p));
}
fn hs_step(ray: VtRay, ta: f32, tb: f32, kd: f32) -> HiiLight {
  if (!hs_held) { hs_was = hs_both(hs_o + ta * hs_d); }
  let A = hs_was;
  let B = hs_both(hs_o + tb * hs_d);
  hs_was = B;
  hs_held = true;
  let scale = length(hs_d) * hs_pc;
  let per_world = scale / length(ray.d);
  let ds = (tb - ta) * scale;
  let foot = (ray.fp0 + ray.fp_rate * max(tb, 0.0)) * per_world;
  let a = hs_piece(A[0], B[0], ds, foot, per_world, kd / per_world, hii_lag * hs_pc, vt_lag * hs_pc);
  let f = vt_frame.pix.z;
  if (f <= 0.0) { return a; }
  let b = hs_piece(A[1], B[1], ds, foot, per_world, kd / per_world, hii_lag * hs_pc, vt_lag * hs_pc);
  return HiiLight(l_mix(a.add, b.add, f), mix(a.dust, b.dust, f), mix(a.keep, b.keep, f), l_mix(a.sca, b.sca, f));
}
// Longest step (ray t) from t: a share of the way to the nearest front, at the rate it has been coming nearer.
fn hs_limit(ray: VtRay, t: f32) -> f32 {
  if (t >= hs_t.y) { return 1e30; }
  let scale = length(hs_d) * hs_pc;
  let wait = max(hs_t.x - t, 0.0);
  let foot = (ray.fp0 + ray.fp_rate * max(t, 0.0)) * scale / length(ray.d);
  hs_find(hs_o + max(t, hs_t.x) * hs_d);
  let c = min(select(1e30, hs_has[0].edge, hs_has[0].slot != 0u), select(1e30, hs_has[1].edge, hs_has[1].slot != 0u && vt_frame.pix.z > 0.0)) / VT_INTERIOR;
  if (c > 1e20) { return wait + max(0.25 * hs_box.w * hs_pc, foot) / scale; }
  let cell = c * hs_pc;
  var S = 0.0;
  if (hs_held) { S = min(abs(hs_was[0].a.x), abs(hs_was[1].a.x)); }
  let base = max(1.5 * foot, 0.35 * cell);
  let near = clamp(HII_STRIDE * max(S - cell, 0.0) / 1.6, base, 6.0 * cell);
  hii_fp = max(hii_fp, 2.0 * c);
  if (hii_fine <= 0.0) { hii_fine = 0.6 * min(near, base) / hs_pc; } else { hii_fine = min(hii_fine, 0.6 * min(near, base) / hs_pc); }
  return wait + near * (0.7 + 0.6 * ray.jitter) / scale;
}
