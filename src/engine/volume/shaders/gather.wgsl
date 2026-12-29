// Clouds gathered from the disc's own gas (makers/galaxy/physics/gas/gather.ts; CPU twin gatherPoint). Gas now at y came from x on the
// same line from the birthplace, |x|^3 = |y|^3 + A |y|^2 (1 + (|y| / R)^8)^(-1/4) (1 - |y|^3 / L^3)^2 with L^3 = 4 A R^2, and is |dx/dy| times as dense. All of the
// disc's gas is read at x: maps, layers and the noise's large eddies; small ones form where the gas is now (inner). Local units throughout. Overlapping clouds move the point one after
// the other, by row, so a node's list has every cloud that a moved point can still meet (hii-gpu.ts pads them).
const GK_MAX: u32 = 8u;
// rank: what it moves over the distance, where the ray passes nearest. share: how much of its region is drawn (vt_hii_seat).
struct GkCloud { at: vec3f, pull: f32, reach: f32, row: u32, rank: f32, share: f32 }
var<private> gk_n: u32 = 0u;
var<private> gk_at: array<GkCloud, 8>;
// inner: the width that parts eddies which came with the gas from those made since: wavelengths above about the distance
// to the cloud's middle came with it (gamer_resolve is a half at .375 of a wavelength). 0: nothing moved.
// by: p less the point asked for, without the rounding of a galaxy's own coordinates.
struct GkMoved { p: vec3f, dense: f32, stretch: f32, inner: f32, by: vec3f }
const GK_INNER: f32 = 0.375;

// x: the moved volume over |y|^2 but for y^2, y: 1 - (|y| / L)^3, z: (|y| / R)^8. r2: distance squared.
fn gk_law(pull: f32, reach: f32, r2: f32) -> vec3f {
  let v = r2 / (reach * reach);
  var q = 4.0 * pull * r2 / (reach * reach * reach);
  q *= q;
  q *= q;
  return vec3f(pull * inverseSqrt(sqrt(1.0 + q)), max(1.0 - v * sqrt(v), 0.0), q);
}
// Whether a ray that passes a cloud at a distance y meets gas that it changed: more than GK_LEAST of its density. |dx/dy| - 1 is
// less than 2 law.x law.y / y, which falls outward, so what is under it there is under it all the way.
const GK_LEAST: f32 = 0.005;
fn gk_shows(pull: f32, reach: f32, y: f32) -> bool {
  let law = gk_law(pull, reach, y * y);
  return 2.0 * law.x * law.y > GK_LEAST * y;
}
fn gk_move(p0: vec3f, fp: f32) -> GkMoved {
  var o = GkMoved(p0, 1.0, 1.0, 0.0, vec3f(0.0));
  for (var i = 0u; i < gk_n; i++) {
    let c = gk_at[i];
    let d = o.p - c.at;
    let r2 = dot(d, d);
    let t = r2 / (c.reach * c.reach);
    if (t >= 1.0) { continue; }
    // A cloud too small to see in this read is left in the disc.
    let seen = c.share * (1.0 - smoothstep(0.06, 0.12, fp / c.reach));
    if (seen <= 0.0) { continue; }
    let y = sqrt(r2 + 0.02 * fp * fp) + 1e-12;
    let law = gk_law(c.pull, c.reach, r2);
    let pull = seen * law.x;
    let s = law.y;
    let dense = 1.0 + pull * s * (2.0 * s / (1.0 + law.z) - 6.0 * (1.0 - s)) / (3.0 * y);
    let moved = pow(1.0 + pull * s * s / y, 0.33333333);
    o.p = c.at + d * moved;
    o.by += d * (moved - 1.0);
    o.dense *= dense;
    o.stretch *= pow(dense, 0.33333333);
    let near = s * s / (GK_INNER * y);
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
// The clouds a span's gas is drawn from.
fn gk_begin(s: VtSpan, ray: VtRay) {
  gk_n = 0u;
  let pr = vt_hii_range(s.node[0]);
  if (pr.y == 0u) { return; }
  let sys = s.sys[0];
  let ol = vt_to_local(sys, ray.o);
  let dl = vt_dir_to_local(sys, ray.d);
  let lw = vt_local_per_world(sys);
  let dd = max(dot(dl, dl), 1e-30);
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    let kind = q.kind_flags & 0xFFu;
    if (kind == VT_PRIM_GROUP) { i += vt_group_miss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fp_rate, lw, 1u << VT_PRIM_HII); continue; }
    if (kind != VT_PRIM_HII) { continue; }
    let seat = vt_hii_seat(q);
    if (seat.share <= 0.0) { continue; }
    let row = seat.row;
    let more = vt_tables[row + HII_GIANT_GAS];
    if (more.x > 0.0 || more.y <= 0.0) { continue; }
    let at = vt_tables[row + HII_GIANT];
    let c = q.centre + at.xyz / q.params.y;
    let o = ol - c;
    let near = o + clamp(-dot(o, dl) / dd, s.t0, s.t1) * dl;
    // more.z: how far another cloud can move a point before it meets this one.
    let far = (more.y + more.z) / q.params.y;
    let l = more.y / q.params.y;
    if (dot(near, near) < far * far && gk_shows(at.w / q.params.y, l, max(length(near) - more.z / q.params.y, 0.02 * l))) {
      let y = max(length(near), 0.02 * l);
      let law = gk_law(at.w / q.params.y, l, y * y);
      gk_add(GkCloud(c, at.w / q.params.y, l, row, seat.share * law.x * law.y * law.y / y, seat.share));
    }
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
