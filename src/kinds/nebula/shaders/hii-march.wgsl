// Ionised regions round young clusters as the march reads them (DESIGN in
// makers/galaxy/physics/nebular/front.ts; CPU twin kinds/nebula/hii-map.ts). A region is a prim on
// the octree's nodes (VT_PRIM_HII); its rows sit in vt_tables:
//   0  mean front radius (pc), ionising light used by hydrogen (1e49/s, all directions),
//      mean share of it absorbed, largest front radius (pc)
//   1  atlas cell x, y, map size n (0: no map), share of the starlight in no single star
//   2  birth cloud centre from the star (pc), its sigma (pc)
//   3  birth cloud peak (V optical depth per pc, before the field), V optical depth per pc per H/cm^3,
//      line light per 1e49 photons/s (1e6 Lsun r), starlight (1e6 Lsun r)
//   4  giant cloud centre from the star (pc), its sigma (pc)
//   5  giant cloud peak (V optical depth per pc, before the field), radius (pc) where it ends and, for the view
//      from afar, V optical depth through its middle, before the field (all 0 but for one region of each complex),
//      radius (pc) the region stays within
//   6  crafted gas (crafted-march.wgsl): first row of its block (0: none), share of the swept gas left in the walls,
//      share of the region's light left for the map, starlight on its dust (1e6 Lsun r; with the association's other stars)
//   7  its high- and low-ion lines against the reference region of VT_SYS_COLOUR rows 0 and 2, share of photons left where
//      O++ gives way to O+ in even gas, mean share of its gas in O++ (hii-clusters.ts, lineMix)
//   8  star (system's local units), radius (pc) at which its light outside itself has gone
//   9  pc per local unit, system, leaked photons the thin gas takes over the layer's own, times r^2 (pc^2),
//      V optical depth of its wall before it has a map
//   10 1 where the stored sum in use holds it, 1 where the next set does (hii-sum.wgsl), its eddies' speed at 1 pc over
//      that of ionised gas (0: the same push everywhere), and how far they go by its age (pc at 1 pc)
//   11 [S II] over the reference region's over its mean share, mean share of the [N II] zone
// VT_SYS_COLOUR rows of its galaxy: band light of the three line groups and of the young stars, per 1e6 Lsun r.
struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: bool, knot: HiiKnot }
struct HiiLight { add: Light, dust: f32, keep: f32, sca: Light }

var<private> hii_n: u32 = 0u;
var<private> hii_at: array<HiiActive, 12>;

// Line light per 1e6 Lsun r of hydrogen light for a mix of the four groups.
fn hii_lines(row: u32, mix: vec4f) -> Light {
  let own = vt_tables[row + HII_LINES];
  return m_neb_high * (mix.x * own.x) + m_neb_h * mix.y + m_neb_low * (mix.z * own.y) + m_neb_rim * (mix.w * vt_tables[row + HII_RIM].x);
}
fn hii_weight(row: u32) -> f32 { let m = vt_tables[row + HII_GIANT_GAS]; return select(0.0, m.y, m.x > 0.0); }
// Where a ray is in a ball of radius R round its origin less oc: ray t of its two ends, the second under the first if nowhere.
fn hii_ball(oc: vec3f, d: vec3f, R: f32) -> vec2f {
  let a = max(dot(d, d), 1e-30);
  let b = dot(oc, d) / a;
  let near = oc - b * d;
  let disc = (R * R - dot(near, near)) / a;
  if (disc <= 0.0) { return vec2f(1e30, -1e30); }
  let h = sqrt(disc);
  return vec2f(-b - h, -b + h);
}
// ... and in what a region has: its own ball and that of its complex's giant cloud, if it carries that, which can stand hundreds of
// parsecs from the star. A ray that passes between the two meets neither.
fn hii_chord_of(row: u32, oc: vec3f, d: vec3f) -> vec2f {
  let own = hii_ball(oc, d, hii_own(row));
  let more = vt_tables[row + HII_GIANT_GAS];
  if (more.x <= 0.0) { return own; }
  let giant = hii_ball(oc - vt_tables[row + HII_GIANT].xyz, d, more.y);
  return vec2f(min(own.x, giant.x), max(own.y, giant.y));
}

// Regions this span meets, clipped to it.
fn hii_begin(s: VtSpan, ray: VtRay) -> u32 {
  hii_n = 0u;
  hs_on = false;
  hs_t = vec2f(1e30, -1e30);
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_hii_range(s.node[k]);
    if (pr.y == 0u) { continue; }
    let sys = s.sys[k];
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let lw = vt_local_per_world(sys);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      if (kind == VT_PRIM_GROUP) { i += vt_group_miss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fp_rate, lw, 1u << VT_PRIM_HII); continue; }
      if (kind != VT_PRIM_HII) { continue; }
      let seat = vt_hii_seat(q);
      if (seat.share <= 0.0) { continue; }
      let row = seat.row;
      let cell = vt_tables[row + HII_MAP];
      if (cell.z <= 0.0) { continue; }
      let g = vt_tables[row];
      let pc = q.params.y;
      let oc = (ol - q.centre) * pc;
      let d = dl * pc;
      let a = max(dot(d, d), 1e-30);
      let b = dot(oc, d) / a;
      let chord = hii_chord_of(row, oc, d);
      let t0 = max(s.t0, chord.x);
      let t1 = min(s.t1, chord.y);
      if (t1 <= t0) { continue; }
      let px = (ray.fp0 + ray.fp_rate * max(-b, 0.0)) * lw * pc;
      let kept = vt_tables[row + HII_SUM].xy;
      if (kept.x + kept.y > 0.0) {
        if (!hs_on) { hs_begin(sys, s.node[k], ray, pc); }
        hs_t = vec2f(min(hs_t.x, t0), max(hs_t.y, t1));
      }
      let show = seat.share * smoothstep(HII_MIN_PX, 2.0 * HII_MIN_PX, g.x / max(px, 1e-9)) * (1.0 - mix(kept.x, kept.y, vt_frame.pix.z));
      if (show <= 0.0) { continue; }
      // Past the list's length the faintest here gives way.
      var at = hii_n;
      if (hii_n >= HII_MAX) {
        var least = hii_weight(row) + g.y * show;
        for (var j = 0u; j < HII_MAX; j++) {
          let v = hii_weight(hii_at[j].row) + vt_tables[hii_at[j].row].y * hii_at[j].show;
          if (v < least) { least = v; at = j; }
        }
        if (at >= HII_MAX) { continue; }
      } else { hii_n += 1u; }
      hii_at[at] = HiiActive(row, hii_own(row), hii_lit(row), pc, t0, t1, sqrt(a), oc, d, show, false, HiiKnot(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0));
      crf_begin(at, row, oc, d, px, t0 * sqrt(a), t1 * sqrt(a));
    }
  }
  return hii_n + u32(hs_on);
}

// How far (ray t) from t to the next region on this span; 0 inside one.
fn hii_ahead(t: f32) -> f32 {
  var gap = select(1e30, max(hs_t.x - t, 0.0), hs_on && t < hs_t.y);
  for (var i = 0u; i < hii_n; i++) { if (t < hii_at[i].t1) { gap = min(gap, max(hii_at[i].t0 - t, 0.0)); } }
  return gap;
}

// Where no front is near, a step goes this share of the way to where the front could first be met.
const HII_STRIDE: f32 = 0.6;
// Longest step (ray t) from t that still follows the fronts; also sets hii_fp and hii_fine for the next gas sample.
fn hii_limit(ray: VtRay, t: f32) -> f32 {
  var best = 1e30;
  hii_fp = 0.0;
  hii_fine = 0.0;
  var least = 1e30;
  for (var i = 0u; i < hii_n; i++) {
    let h = &hii_at[i];
    if (t >= (*h).t1) { continue; }
    let p = (*h).oc + max(t, (*h).t0) * (*h).dl;
    let r = length(p);
    let wait = max((*h).t0 - t, 0.0);
    if (r > (*h).lit) { best = min(best, wait + max(r - (*h).lit, 0.05 * (*h).lit) / (*h).scale); continue; }
    let per = (*h).scale / length(ray.d);
    // The gas's detail folds the front this far either side of the map's.
    let fold = 1.5 * hii_patch((*h).row) * (*h).knot.front;
    let gap = select(0.0, max(abs((*h).knot.front - (*h).knot.r) - fold, 0.0), (*h).held);
    let px = (ray.fp0 + ray.fp_rate * max(t, 0.0)) * per;
    // The gap is the one toward the star. Along the ray the front comes nearer no faster than its lean allows at the ray's
    // angle to the radius (cloud/variety-2, kinds/remnant/march.wgsl RM_LEAN; here the lean is the map's own, never under 1). A
    // plain 0.4 of the gap stepped over lobes beside the ray and made such parts 15 % too bright; this, 2 % [M, on a corner
    // of one region against steps four times shorter]. A lobe can still be nearer, so no step passes a tenth of the region.
    let c = min(abs(dot(p, (*h).dl)) / max(r * (*h).scale, 1e-20), 1.0);
    let free = HII_STRIDE * gap / (c + max((*h).knot.lean, 1.0) * sqrt(1.0 - c * c));
    // Half as long where the front may be: detail under about a step is lost there.
    let base = max(1.5 * px, select(0.7, 0.35, gap <= 0.0) * hii_patch((*h).row) * r);
    let hollow = select(1e30, max(0.5 * abs((*h).knot.r - (*h).knot.w * (*h).knot.front), 0.12 * (*h).knot.w * (*h).knot.front), (*h).held && (*h).knot.w > 0.02);
    let near = min(min(max(base, min(free, hollow)), 0.1 * (*h).lit), crf_limit(i, p, px));
    // Each ray has its own pace: steps in step with the next ray's would print contour lines on a grazed wall.
    best = min(best, wait + near * (0.7 + 0.6 * ray.jitter) / (*h).scale);
    // Finer detail than this is smaller than a step, and than the depth clumps shift the front by: it would be grain.
    // Far from a front the steps are long, but the dust there is the wider dust and keeps its own detail, as it does
    // on both sides of the region's outer bound.
    if (near / (*h).pc < least) { least = near / (*h).pc; hii_fine = 0.6 * min(near, base) / (*h).pc * (1.0 - smoothstep(0.5, 0.9, r / (*h).lit)); }
    hii_fp = max(hii_fp, 2.0 * hii_patch((*h).row) * r / (*h).pc);
  }
  return select(best, min(best, hs_limit(ray, t)), hs_on);
}

// Light and dust of every region on this span over [ta, tb]. dust: V optical
// depth added; keep: share of the disc's own dust left (its gas is swept out).
fn hii_step(ray: VtRay, ta: f32, tb: f32, kd: f32) -> HiiLight {
  var o = HiiLight(l_zero(), 0.0, 1.0, l_zero());
  // Gas is shared: a cloud is cut by every front, so clouds, walls and cavities are summed first.
  var clouds = 0.0;
  var dense = 0.0;
  var walls = 0.0;
  var open = 1.0;
  var flux = l_zero();
  let k3 = l_ext();
  let was = hii_lag;
  hii_lag = vt_lag;
  hii_x = max(vt_phi, 1e-4) / max(vt_phi_wide, 1e-4);
  var stored = HiiLight(l_zero(), 0.0, 1.0, l_zero());
  if (hs_on && ta < hs_t.y && tb > hs_t.x) { hii_lag = was; stored = hs_step(ray, ta, tb, kd); hii_lag = vt_lag; }
  let here = kd;
  for (var i = 0u; i < hii_n; i++) {
    let h = &hii_at[i];
    let t0 = max(ta, (*h).t0);
    let t1 = min(tb, (*h).t1);
    if (t1 <= t0) { continue; }
    let row = (*h).row;
    let g = vt_tables[row];
    let cloud = vt_tables[row + HII_CLOUD];
    let lum = vt_tables[row + HII_LIGHT];
    let p1 = (*h).oc + t1 * (*h).dl;
    let star = 0.5 * ((*h).oc + t0 * (*h).dl + p1);
    let ds = (t1 - t0) * (*h).scale;             // pc
    let part = (*h).show * ds;
    let more = vt_tables[row + HII_GIANT_GAS];
    var giant = 0.0;
    if (more.x > 0.0) {
      let pg = star - vt_tables[row + HII_GIANT].xyz;
      let gg2 = dot(pg, pg);
      giant = hii_dust * more.x * max(exp(-4.5 * gg2 / (more.y * more.y)) - 0.011109, 0.0) / 0.988891;
      clouds += part * giant;
    }
    let rs = length(star);
    if (rs > (*h).own) { (*h).held = false; continue; }
    let foot = (ray.fp0 + ray.fp_rate * max(t1, 0.0)) * (*h).scale / length(ray.d);
    if (!(*h).held) { (*h).knot = hii_knot(row, (*h).oc + t0 * (*h).dl, foot); }
    let A = (*h).knot;
    let B = hii_knot(row, p1, foot);
    (*h).knot = B;
    (*h).held = true;
    // Where no wall stops the light it runs on into the disc's thin gas: hand it over a long way, not at a ball's surface.
    let bound = 1.0 - smoothstep(0.85 * (*h).lit, (*h).lit, rs);
    let window = bound * (1.0 - (1.0 - 0.5 * (A.closed + B.closed)) * smoothstep(HII_FADE, 1.0, 1.3 * rs / (*h).lit));
    let R = sqrt(A.front * B.front);
    let K = 0.5 * (A.k + B.k);
    let w = 0.5 * (A.w + B.w);
    let a = 0.5 * (A.soft + B.soft);
    let k = K / R;
    let D = R * (1.0 - w);
    let b0 = A.front - A.r;
    let b1 = B.front - B.r;
    let d0 = b0 + hii_shift(A, was * (*h).pc);
    let d1 = b1 + hii_shift(B, hii_lag * (*h).pc);
    let dd = d1 - d0;
    let dm = 0.5 * (d0 + d1);
    let V = max(hii_volume(K, w), 1e-5);
    let cut = exp(-clamp(k * D, -60.0, 60.0));
    // Emission per volume that uses this direction's photons, 1e49/s per pc^3.
    let craft = vt_tables[row + HII_CRAFT];
    let J = 0.5 * (A.used + B.used) * g.y * craft.z / (12.566371 * (R * R * R * V + 2.0 * a * a * R * hii_depth(K, w)));
    // The hot wind's surface is folded by the eddies it mixes with (Lancaster+2021 [R]; rms 0.3 of its radius [A]), not
    // by clumps: that would leave them as loose lit dots in the hollow.
    let fold = 0.3 * w * R;
    let glow0 = hii_edge_mean(d0, d1, k, a) - cut * hii_edge_mean(min(b0, d0) - D - fold * A.eddy, min(b1, d1) - D - fold * B.eddy, k, a);
    let per_world = (*h).scale / length(ray.d);
    let cr = crf_step(i, row, (*h).oc + t0 * (*h).dl, p1, star, foot, R, K, w, V, 0.5 * (A.used + B.used), g.y * craft.z);
    // Gas far denser than the ionised gas at this distance is still neutral: globules, lanes and pillar heads inside the front.
    let pm = star - cloud.xyz;
    let own_cloud = hii_dust * lum.x * exp(-0.5 * min(dot(pm, pm) / (cloud.w * cloud.w), 80.0));
    clouds += part * own_cloud;
    let here_n = (kd * length(ray.d) / (*h).scale + own_cloud + giant) / lum.y;
    let warm = sqrt(3.0 * g.y / (12.566371 * HII_RECOMB * max(rs * rs * rs, 1e-6)));
    let y = here_n / (1.6 * here_n / max(hii_x, 1e-3) + 4.0 * warm + 1e-20);
    let ion = 1.0 / (1.0 + y * y * y * y);
    let glow = ion * cr.glow * window * max(glow0, 0.0) * J * hii_clumps(vt_phi, vt_phi_fp * (*h).pc, R);
    if (cr.skin > 0.0) {
      let L = hii_layers(row, cr.left, 1.0, 3.0);
      o.add += hii_lines(row, L) * ((*h).show * window * lum.z * cr.skin * ds * per_world * per_world);
    }
    let small = crf_bodies(i, t1 * (*h).scale);
    if (small.x + small.y > 0.0) {
      o.add += hii_lines(row, vec4f(0.3 * small.x, small.x + small.y, 2.0 * small.y, 2.0 * HII_RIM_MEAN * small.y)) * ((*h).show * lum.z * per_world * per_world);
    }
    if (glow > 0.0) {
      // Of all the star's photons in this direction. Where many leak, none of the gas is near the edge of ionisation
      // and the low-ion lines stay faint.
      let s = 1.0 - 0.5 * (A.used + B.used) * (1.0 - 0.5 * (hii_left(K, w, 1.0 - d0 / R, V) + hii_left(K, w, 1.0 - d1 / R, V)));
      let L = hii_layers(row, s, rs / R, hii_x);
      let c = hii_lines(row, L);
      o.add += c * ((*h).show * lum.z * glow * ds * per_world * per_world);
    }
    // Share of the step inside the front, softened like the glow.
    let inside = window * ion * select(1.0 - 0.5 * exp(-min(dm / a, 80.0)), 0.5 * exp(max(dm / a, -80.0)), dm < 0.0);
    // Swept wall: falls as e^(d / W) outside the front and holds swept R^2 per solid angle.
    let W = max(0.5 * (A.wall + B.wall), a);
    let e = W / R;
    let nw = craft.y * 0.5 * (A.closed + B.closed) * 0.5 * (A.swept + B.swept) / (W * (1.0 + 2.0 * e + 2.0 * e * e));
    let x0 = exp(min(d0, 0.0) / W);
    let x1 = exp(min(d1, 0.0) / W);
    var wall = 0.0;
    if (abs(dd) < 0.02 * W) { wall = select(0.0, exp(dm / W), dm < 0.0); }
    else { wall = (W * (x1 - x0)) / dd; }
    wall *= window * nw * lum.y * min(hii_x, 8.0);
    // Ionised gas keeps its grains, at its own density.
    let grains = sqrt((glow + window * cr.skin) / HII_RECOMB) * lum.y;
    // A piece keeps its gas where no light reaches it.
    dense += part * (grains + cr.gas * lum.y * (1.0 - inside * (1.0 - cr.shade))) + (*h).show * small.z;
    // A wall is eaten by every other region's light, not by its own: neighbours that meet open into one cavity. Each
    // still emits its own stars' photons once, so the light of the two adds up.
    let rest = max(1.0 - (*h).show * inside, 1e-4);
    walls += part * wall / rest;
    open *= rest;
    // Starlight here, dimmed by the wall it has come through.
    let rm = max(0.5 * (A.r + B.r), 0.02 * R);
    // Before the wall it crosses the ionised gas, whose density goes as the root of its glow: e^(-k d / 2).
    let half_k = max(0.5 * k, 1e-3 / R);
    let crossed = sqrt(J / HII_RECOMB) * lum.y * max(exp(-half_k * clamp(dm, 0.0, D)) - exp(-half_k * D), 0.0) / half_k;
    // Gas past the front is taken as dense all the way as it is here.
    let through = crossed + nw * lum.y * W * (1.0 - exp(min(dm, 0.0) / W)) + max(-dm, 0.0) * (here / per_world * (1.0 - inside) + clouds / max(ds, 1e-20)) + cr.over * lum.y;
    let mu = dot(star / max(rs, 1e-6), -normalize((*h).dl));
    let reach = l_mul(l_phase(mu), l_attn(k3, through, 60.0)) * (cr.star * (*h).show * bound * per_world * per_world / 12.566371);
    // The gas's own line light falls on the cloud too, from a body as wide as the region.
    flux += l_mul(reach, m_neb_young) * (craft.w / (rm * rm)) + l_mul(reach, hii_lines(row, vec4f(vec3f(1.0), HII_RIM_MEAN))) * (lum.z * g.y * g.z / (rs * rs + 0.5 * R * R));
  }
  o.keep *= open;
  o.dust = (clouds + walls) * open + dense;
  o.sca = l_mul(flux, l_mul(k3, l_albedo())) * (o.dust + kd * o.keep * (tb - ta) * length(ray.d));
  // The few still on the list, beside the stored ones: each cuts the other's clouds.
  o.add += stored.add;
  o.sca += stored.sca;
  o.dust = o.dust * stored.keep + stored.dust * o.keep;
  o.keep *= stored.keep;
  return o;
}

// ------------------------------------------------------------ light past a region's own bounds
// The dust beyond hii_lit is the wider dust, lit through region_froxel: 1/r^2 from the star, dimmed by the region's
// wall and the mean dust on the way, and tapered by (1 - r^2 / reach^2)^2 to nothing where the disc's own light takes
// over. Inside, hii_step lights the dust; the two meet over the same few per cent of the radius.
const HII_JOIN: f32 = 0.925;
// Thin gas holds only so much ionised hydrogen: about this many times the layer's mean light [A].
const HII_HALO_MAX: f32 = 20.0;
fn hii_taper(s: f32, b2: f32, reach2: f32) -> f32 {
  let b = sqrt(b2);
  return atan(s / b) / b - 2.0 * s / reach2 + s * (b2 + s * s / 3.0) / (reach2 * reach2);
}
// Its integral over [s0, s1] of a line passing the star at b, where that is within sqrt(within2).
fn hii_chord(s0: f32, s1: f32, b2: f32, within2: f32, reach2: f32) -> f32 {
  if (within2 <= b2) { return 0.0; }
  let c = sqrt(within2 - b2);
  let x0 = clamp(s0, -c, c);
  let x1 = clamp(s1, -c, c);
  return select(0.0, hii_taper(x1, b2, reach2) - hii_taper(x0, b2, reach2), x1 > x0);
}
// xyz: light scattered to the viewer by a unit of dust in a froxel cell, over the bands' opacity and albedo; w: the thin
// gas's ionising light over the layer's own. at: the cell's middle from the star, pc; d: pc per t; [t0, t1]: the cell's
// depth from there; half: half its width, pc; kappa: V optical depth per pc; px: the region's radius in pixels.
fn hii_shine(row: u32, sys: u32, at: vec3f, d: vec3f, t0: f32, t1: f32, half: f32, kappa: f32, px: f32, per_world: f32) -> vec4f {
  let g = vt_tables[row];
  let reach = vt_tables[row + HII_PLACE].w;
  let speed = length(d);
  let u = d / speed;
  let along = dot(at, u);
  let off = at - along * u;
  let b2 = dot(off, off) + 0.25 * half * half + 1.0;
  let r2 = reach * reach;
  if (b2 >= r2) { return vec4f(0.0); }
  let s0 = along + t0 * speed;
  let s1 = along + t1 * speed;
  let lit = HII_JOIN * hii_lit(row);
  let c = sqrt(r2 - b2);
  if (s0 >= c || s1 <= -c) { return vec4f(0.0); }
  let all = max(hii_chord(s0, s1, b2, r2, r2) - hii_chord(s0, s1, b2, lit * lit, r2), 0.0) / (s1 - s0);
  let soft = b2 + 0.25 * lit * lit;
  let halo = max(hii_chord(s0, s1, soft, r2, r2), 0.0) / (s1 - s0);
  let pos = off + 0.5 * (clamp(s0, -c, c) + clamp(s1, -c, c)) * u;
  let r = max(length(pos), 1e-3);
  // Which way the light gets out is the front map's to say; without one, the mean.
  var wall = vt_tables[row + HII_OWN].w;
  var open = 1.0;
  let cell = vt_tables[row + HII_MAP];
  let own = smoothstep(HII_MIN_PX, 2.0 * HII_MIN_PX, px);
  if (cell.z > 0.0 && own > 0.0) {
    let m = hii_level(cell, hii_oct(pos / r), u32(log2(cell.z / 16.0))).b;
    let w = vt_tables[row + HII_CRAFT].y * m.w * exp(m.y) * vt_tables[row + HII_LIGHT].y / (1.0 + 2.0 * m.z + 2.0 * m.z * m.z);
    wall = mix(wall, w, own);
    open = mix(1.0, min((1.0 - m.w) / max(1.0 - g.z, 0.1), 4.0), own);
  }
  let k = vt_band(sys, VT_BAND_EXT).xyz;
  let own_colours = vt_systems[sys].tables.x + VT_SYS_COLOUR;
  let lum = vt_tables[row + HII_LIGHT];
  let mix7 = vt_tables[row + HII_LINES];
  let lines = vt_tables[own_colours].xyz * mix7.x + vt_tables[own_colours + 1u].xyz + vt_tables[own_colours + 2u].xyz * mix7.y
    + vec3f(vt_tables[own_colours].w, vt_tables[own_colours + 1u].w, vt_tables[own_colours + 2u].w) * (vt_tables[row + HII_RIM].x * HII_RIM_MEAN);
  let light = vt_tables[own_colours + 3u].xyz * vt_tables[row + HII_CRAFT].w + lines * (lum.z * g.y * g.z);
  let through = b_attn(k, wall + kappa * max(r - lit, 0.0), 60.0) * b_phase(vt_band(sys, VT_BAND_PHASE).xyz, -dot(pos / r, u));
  return vec4f(light * through * (all * per_world * per_world / 12.566371), halo * open * vt_tables[row + HII_OWN].z);
}
