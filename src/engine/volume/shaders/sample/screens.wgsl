// What a ray meets at one depth: named clouds, where it passes nearest to their middle, and things too small on the picture to show a
// shape, as light. Part of vt-sample.wgsl.
// val: a cloud's column (tau_V); hi: its neutral hydrogen (as neb.z of a sample, times path); lines, stars: light as VtNebGlow has it.
struct VtMarchHit { t: f32, val: f32, hi: f32, stars: f32, lines: vec4f }
const SCREENS_MAX: u32 = 16u;
// Those of a span, in order along the ray.
var<private> screens: array<VtMarchHit, 16>;
var<private> screen_count: u32 = 0u;
// Past the length of the list the nearest one takes it in.
fn screen_add(added: VtMarchHit) {
  if (screen_count >= SCREENS_MAX) {
    var nearest = 0u;
    for (var i = 1u; i < SCREENS_MAX; i++) { if (abs(screens[i].t - added.t) < abs(screens[nearest].t - added.t)) { nearest = i; } }
    let held = screens[nearest];
    let sum = held.val + added.val;
    screens[nearest] = VtMarchHit(mix(held.t, added.t, added.val / max(sum, 1e-30)), sum, held.hi + added.hi, held.stars + added.stars, held.lines + added.lines);
    return;
  }
  var place = screen_count;
  while (place > 0u) {
    if (!(screens[place - 1u].t > added.t)) { break; }
    screens[place] = screens[place - 1u];
    place -= 1u;
  }
  screens[place] = added;
  screen_count += 1u;
}
fn cloud_screen_add(at: f32, col: f32, hydrogen: f32) { screen_add(VtMarchHit(at, col, hydrogen, 0.0, vec4f(0.0))); }
// Light of a Gaussian of squared width s2, seen side2 off its middle: what vt_neb_add spreads along the ray, at its depth.
fn light_screen_add(at: f32, side2: f32, s2: f32, lines: vec4f, stars: f32) {
  if (side2 > 30.0 * s2) { return; }
  let share = exp(-0.5 * side2 / s2) / (6.283185307 * s2);
  screen_add(VtMarchHit(at, 0.0, 0.0, share * stars, share * lines));
}
// q: a VT_PRIM_CLOUD; ol, dl: the ray in its galaxy's units, lw of them to a world unit.
fn cloud_screen_meet(s: VtSpan, ray: VtRay, sys: u32, q: VtPrim, ol: vec3f, dl: vec3f, lw: f32) {
  let m = q.rows;
  let oc = ol - q.centre;
  let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
  let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
  let vv = max(dot(v, v), 1e-30);
  let ts = -dot(u0, v) / vv;
  let wq = u0 + ts * v;
  let qq = dot(wq, wq);
  let at = max(ts, ray.t0);
  if (qq > 30.0 || at < s.t0 || at >= s.t1) { return; }
  let mean = q.params.x * length(dl) * exp(-0.5 * qq) / sqrt(vv) * vt_cloud_ahead((ray.t0 - ts) * sqrt(vv));
  if (mean < VT_CLOUD_LEAST) { return; }
  let s_big = 1.0 / sqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
  let fine = max((ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw, 0.02 * s_big);
  let coarse = max(fine, min(2.0 * s_big, q.params.y));
  let col = mean * vt_cloud_detail(vt_dir_to_local(sys, ray.o) + at * dl, dl / sqrt(vv), q.centre.z, vec2f(fine, coarse), mean, q.params.w);
  var hydrogen = 0.0;
  if (q.params.z > 0.0 && vt_tables[VT_FRAME_STEPS].y > 0.0) { hydrogen = col * q.params.z * vt_hi_gain(ol + at * dl).x; }
  cloud_screen_add(at, col, hydrogen);
}
// oc: from the middle of a shell or a planetary nebula to the ray's start.
fn small_screen_meet(s: VtSpan, ray: VtRay, kind: u32, q: VtPrim, oc: vec3f, dl: vec3f, lw: f32) {
  let at = -dot(oc, dl) / max(dot(dl, dl), 1e-30);
  if (at < s.t0 || at >= s.t1) { return; }
  let off = oc + at * dl;
  let side2 = dot(off, off);
  let fp = (ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw;
  if (kind == VT_PRIM_PN) { pn_screen(at, side2, q, fp, lw); } else { rm_screen(at, side2, q, fp, lw); }
}
// For the kernels that meet nothing else (engine/volume/shaders/march/asks.wgsl).
fn screens_begin(s: VtSpan, ray: VtRay) {
  screen_count = 0u;
  for (var k = 0u; k < s.n; k++) {
    let listed = vt_prim_range(s.node[k]);
    if (listed.y == 0u) { continue; }
    let sys = s.sys[k];
    vt_load(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let lw = vt_local_per_world(sys);
    for (var i = 0u; i < listed.y; i++) {
      let at = listed.x + i;
      // #count screen_met
      let q = vt_prims_buf[at];
      let kind = q.kind_flags & 0xFFu;
      if (kind == VT_PRIM_GROUP) {
        i += vt_group_miss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fp_rate, lw, (1u << VT_PRIM_CLOUD) | (1u << VT_PRIM_SHELL) | (1u << VT_PRIM_PN));
        continue;
      }
      if (kind == VT_PRIM_CLOUD) { cloud_screen_meet(s, ray, sys, q, ol, dl, lw); }
      if (kind == VT_PRIM_SHELL || kind == VT_PRIM_PN) { small_screen_meet(s, ray, kind, q, vt_from_centre(sys, ray.o, q), dl, lw); }
    }
  }
}
