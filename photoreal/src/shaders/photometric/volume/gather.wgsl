// Clouds gathered from the disc's own gas (physics/gas/gather.ts; CPU twin gatherPoint). Gas now at y came from x on the
// same line from the birthplace, |x|^3 = |y|^3 + A |y|^2 (1 - |y|^2 / L^2)^2, and is |dx/dy| times as dense. All of the
// disc's gas is read at x: maps, layers and the noise's large eddies; small ones form where the gas is now (inner). Local units throughout. Overlapping clouds move the point one after
// the other, by row, so a node's list has every cloud that a moved point can still meet (hii-gpu.ts pads them).
const GK_MAX: u32 = 8u;
// edge: 1 / R^2 of a clump, which ends at R (A |y|^2 / (1 + |y|^2 / R^2) above); 0: a cloud.
// rank: what it moves over the distance, where the ray passes nearest (gk_effect).
struct GkCloud { at: vec3f, pull: f32, reach: f32, row: u32, edge: f32, rank: f32 }
var<private> gk_n: u32 = 0u;
var<private> gk_at: array<GkCloud, 8>;
// inner: the width that parts eddies which came with the gas from those made since: wavelengths above about the distance
// to the cloud's middle came with it (gamer_resolve is a half at .375 of a wavelength). 0: nothing moved.
struct GkMoved { p: vec3f, dense: f32, stretch: f32, inner: f32 }
const GK_INNER: f32 = 0.375;

fn gk_move(p0: vec3f, fp: f32) -> GkMoved {
  var o = GkMoved(p0, 1.0, 1.0, 0.0);
  for (var i = 0u; i < gk_n; i++) {
    let c = gk_at[i];
    let d = o.p - c.at;
    let r2 = dot(d, d);
    let t = r2 / (c.reach * c.reach);
    if (t >= 1.0) { continue; }
    // A cloud too small to see in this read is left in the disc.
    let pull = c.pull * (1.0 - smoothstep(0.06, 0.12, fp / c.reach));
    if (pull <= 0.0) { continue; }
    let y = sqrt(r2 + 0.02 * fp * fp) + 1e-12;
    let s = 1.0 - t;
    let q = 1.0 / (1.0 + y * y * c.edge);
    let dense = 1.0 + pull * q * (2.0 * s * s * q - 4.0 * t * s) / (3.0 * y);
    o.p = c.at + d * pow(1.0 + pull * s * s * q / y, 0.33333333);
    o.dense *= dense;
    o.stretch *= pow(dense, 0.33333333);
    let near = s * s * q / (GK_INNER * y);
    o.inner += near * near;
  }
  if (o.inner > 0.0) { o.inner = inverseSqrt(o.inner); }
  return o;
}
fn gk_add(c: GkCloud) {
  var n = gk_n;
  if (n >= GK_MAX) {
    // The one that changes the gas least gives way (hii-clusters.ts, nearest).
    var least = c.rank;
    var at = GK_MAX;
    for (var j = 0u; j < GK_MAX; j++) { if (gk_at[j].rank < least) { least = gk_at[j].rank; at = j; } }
    if (at >= GK_MAX) { return; }
    for (var j = at; j + 1u < GK_MAX; j++) { gk_at[j] = gk_at[j + 1u]; }
    n = GK_MAX - 1u;
  }
  var i = n;
  while (i > 0u && gk_at[i - 1u].row > c.row) { gk_at[i] = gk_at[i - 1u]; i -= 1u; }
  gk_at[i] = c;
  gk_n = n + 1u;
}
// Adds a cloud (A, L, and how far another can move a point before it meets this one) if the span meets it.
fn gk_meet(c: vec3f, g: vec3f, edge: f32, row: u32, ol: vec3f, dl: vec3f, t0: f32, t1: f32) {
  let o = ol - c;
  let near = o + clamp(-dot(o, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl;
  let far = g.y + g.z;
  let r2 = dot(near, near);
  if (r2 < far * far) {
    let y = max(sqrt(r2), 0.02 * g.y);
    let s = max(1.0 - y * y / (g.y * g.y), 0.0);
    gk_add(GkCloud(c, g.x, g.y, row, edge, g.x * s * s / (y * (1.0 + y * y * edge))));
  }
}
// The clouds a span's gas is drawn from.
fn gk_begin(s: VtSpan, ray: VtRay) {
  gk_n = 0u;
  let pr = vt_prim_range(s.node[0]);
  if (pr.y == 0u) { return; }
  let sys = s.sys[0];
  let ol = vt_to_local(sys, ray.o);
  let dl = vt_dir_to_local(sys, ray.d);
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    if ((q.kind_flags & 0xFFu) != VT_PRIM_HII) { continue; }
    let row = u32(q.params.x);
    // The clump its cluster formed from, then its complex's cloud: a clump lies inside a cloud, so every clump goes first.
    let clump = vt_tables[row + 12u];
    let far = vt_tables[row + 13u];
    if (far.x > 0.0) { gk_meet(q.centre + clump.xyz / q.params.y, vec3f(clump.w, far.xy) / q.params.y, (q.params.y / far.z) * (q.params.y / far.z), row, ol, dl, s.t0, s.t1); }
    let more = vt_tables[row + 5u];
    if (more.x > 0.0 || more.y <= 0.0) { continue; }
    let at = vt_tables[row + 4u];
    gk_meet(q.centre + at.xyz / q.params.y, vec3f(at.w, more.yz) / q.params.y, 0.0, row + 0x1000000u, ol, dl, s.t0, s.t1);
  }
}
// Longest step (local units) at p that still follows a cloud's rise toward its middle.
fn gk_step(p: vec3f) -> f32 {
  var best = 1e30;
  for (var i = 0u; i < gk_n; i++) {
    let r = length(p - gk_at[i].at);
    let c = gk_at[i];
    best = min(best, max(abs(r - c.reach) * f32(r > c.reach), 0.3 * r + 0.004 * c.reach));
  }
  return best;
}
