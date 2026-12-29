// What a march collects on a span: glowing gas, clouds, nebulae, regions and their stored sums. Part of vt-sample.wgsl.
// Neutral hydrogen over dust optical depth in cold and warm HI, relative to
// 1 / 4.88e-22 cm^2 (gas-maps.ts hydrogenPerDust): the gas-to-dust ratio by
// radius of the primary disc. Read only when VT_HI is set (the 21 cm line).
fn vt_hi_gain(pl: vec3f) -> vec2f {
  let cr = vt_sys_row + VT_SYS_COMP;
  let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
  let gb = bitcast<vec4u>(vt_tables[cr + VT_PART_INFO]).z;
  let u = log(max(length(q.xy), 1e-9) / vt_tables[gb].x) / vt_tables[gb].y;
  let x = clamp(u * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(floor(x)), u32(VT_GAS_TABLE - 2));
  let r = gb + GAS_BLOCK_HYDROGEN;
  let v = mix(vt_tables[r + i / 4u][i % 4u], vt_tables[r + (i + 1u) / 4u][(i + 1u) % 4u], x - f32(i));
  return vec2f(v, v * vt_tables[r - 1u].z);
}

// Lean march-only sampler helpers (Item 6: avoids carrying 36-float VtPhys,
// 20-word VtSpan, 16-word VtNode, and 80-word VtPrimHits across the inner loop).
// neb: H II and diffuse ionised profiles, and neutral hydrogen (as dust depth per world unit times vt_hi_gain).
// The part of a cloud's Gaussian column ahead of the ray's start, so a cloud thins out as the camera
// passes through it. x: start less closest approach, in the cloud's sigmas along the ray.
fn vt_cloud_ahead(x: f32) -> f32 { return 0.5 - vt_gauss_cdf(x, 1.0); }

// Clumping of ionised gas: its light goes as phi^0.4 over that power's mean at footprint fp pc (measured on the
// field, within 3%). ln n_e then has an rms of 0.45, as measured in H II regions and the warm layer (0.4-0.7,
// Berkhuijsen & Fletcher 2008 [recalled]); the field's own 2.2 is that of cold, Mach 5-10 gas.
// Where the field is not drawn, or only partly (vt_drawn), its light is the mean: 1.
var<private> vt_drawn: vec2f = vec2f(1.0, 0.0); // the field last read, and the share of it that is drawn
fn vt_ion_clumps(fp: f32) -> f32 {
  if (vt_drawn.y <= 0.0) { return 1.0; }
  return mix(1.0, pow(max(vt_drawn.x, 1e-6), 0.4) / (0.55 + 0.45 * fp / (fp + 12.0)), vt_drawn.y);
}
// Smooth line light per local volume: regions too small to draw, and the diffuse layer lit by what leaks from the others.
var<private> vt_wisp: f32 = 1.0;
fn vt_glowing(gd: VtGasDirect, d: f32, h: f32, hd: f32, fpl: f32) -> vec2f {
  vt_wisp = vt_ion_clumps(1000.0 * fpl / max(hd, 1e-9));
  return vec2f(gd.young * vt_gauss(d, h), gd.dig * vt_expp(d, hd)) * vt_wisp;
}

struct VtMarchSample { kd: f32, neb: vec3f }
struct VtPageCache {
  lo: vec3f,
  inv_e: f32,
  base: vec3f,
  scale: f32,
  step: vec3f,   // lo is an offset from the origin
  level_ok: i32, // vt_node_level(page), or 0x7FFFFFFF if direct fast path disabled
}
// A cluster's light along the ray: a Gaussian of column val centred on t, with
// inverse width rate. at = the share of it already passed (vt_gauss_cdf).
// The dust round a compact H II region glows with it, over a wider chord
// (dv_region_glow): amp = its column of light, side = distance of the ray from
// the centre and half = half its chord, in the region's sigmas (0: none),
// inv = the edge's own term, near = 1 / (4 pi sigma^2), heat = power its dust absorbs
// per unit depth there, begin = where the last call ended.
struct VtMarchGlow { t: f32, rate: f32, val: f32, tag: u32, at: f32, begin: f32, amp: f32, side: f32, half: f32, inv: f32, near: f32, heat: f32 }
// Tags of a region's glow besides the catalogue's: its line light from afar, and its cluster's unresolved
// stars, a Gaussian of sigma 1 pc (young clusters are 1-3 pc across, Portegies Zwart+2010).
const VT_GLOW_HII: u32 = 0x80000000u; // plus the region's first row
const VT_GLOW_SUM: u32 = 0xC0000000u; // plus the record that holds regions' summed light (prims.ts regionSums)
const VT_GLOW_YOUNG: u32 = 0xFFFFFFFDu;
const VT_YOUNG_PC: f32 = 1.0;
// Past this many of a kind the light goes to the nearest one held.
const VT_SHARED: u32 = 5u;
// Light of nebulae, laid out the same way. val: high ions, hydrogen, [N II], [S II] with [O I]; young: stars (l_nebula, l_rim).
struct VtNebGlow { val: vec4f, t: f32, rate: f32, young: f32, at: f32 }
const VT_NEBS: u32 = 8u;
struct VtMarchHits { glows: u32, glow: array<VtMarchGlow, 16>, nebs: u32, neb: array<VtNebGlow, 8> }
// Light on this ray round ts, over a width of 1 / rate. A full list gives it to the nearest entry: none is lost.
fn vt_neb_put(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, rate: f32, val: vec4f, young: f32) {
  let n = (*hits).nebs;
  if (n < VT_NEBS) {
    (*hits).neb[n] = VtNebGlow(val, ts, rate, young, vt_gauss_cdf(s.t0 - ts, 1.0 / rate));
    (*hits).nebs = n + 1u;
    return;
  }
  var at = 0u;
  for (var j = 1u; j < n; j++) { if (abs((*hits).neb[j].t - ts) < abs((*hits).neb[at].t - ts)) { at = j; } }
  (*hits).neb[at].val += val;
  (*hits).neb[at].young += young;
}
// A Gaussian of columns val and young (1e6 Lsun r) and squared width s2 (local units), dd off the ray at ts.
fn vt_neb_add(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, dd: f32, s2: f32, speed: f32, val: vec4f, young: f32) {
  if (dd > 30.0 * s2) { return; }
  let rate = speed / sqrt(s2);
  let reach = sqrt(30.0 - dd / s2) / rate;
  if (ts + reach <= s.t0 || ts - reach >= s.t1) { return; }
  let f = exp(-0.5 * dd / s2) / (6.283185307 * s2);
  vt_neb_put(hits, s, ts, rate, f * val, f * young);
}

fn vt_make_page_cache(sys: u32, page: VtNode) -> VtPageCache {
  let w = page.dust;
  let slot = w & VT_SLOT_MASK;
  let direct_ok = page.child == 0u && (w & VT_RESIDENT) != 0u && slot != VT_NO_SLOT;
  if (!direct_ok) {
    return VtPageCache(vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec3f(0.0), 0x7FFFFFFF);
  }
  let lev = vt_node_level(page);
  let e = vt_edge(lev);
  let dims = vt_atlas_dims(1u);
  let sd = dims / VT_STORED;
  let o = vec3u(slot % sd.x, (slot / sd.x) % sd.y, slot / (sd.x * sd.y)) * VT_STORED;
  let sub = (w >> 20u) & 3u;
  let flat = (w & VT_FLAT) != 0u;
  let inv_dims = 1.0 / vec3f(dims);
  let base = (vec3f(o) + vec3f(1.0, 1.0, 1.0 + f32(sub * VT_FLAT_STORED_Z))) * inv_dims;
  let step = vec3f(VT_INTERIOR, VT_INTERIOR, select(VT_INTERIOR, 0.25 * VT_INTERIOR, flat)) * inv_dims;
  return VtPageCache(vt_box_rel(sys, page), 1.0 / e, base, page.scale_dust, step, lev);
}

// dust-volume-march.wgsl turns the sampler's bound into a step by DV_STEP_V; a cloud's own limit is already one.
const DV_STEP_GK: f32 = 0.35;
// The field value vt_sample_march last used.
var<private> vt_phi: f32 = 1.0;
// ... its mean over hii_fp (local units) where that is wider, and the footprint it was read at.
var<private> vt_phi_wide: f32 = 1.0;
// ... and dust_lag of the two.
var<private> vt_lag: f32 = 0.0;
var<private> vt_phi_fp: f32 = 0.0;
var<private> hii_fp: f32 = 0.0;
// Finest detail the march can follow near a front (local units; 0 away from one).
var<private> hii_fine: f32 = 0.0;

// A Gaussian of column val (1e6 Lsun r) and squared width s2 (local units), dd off the ray at ts.
fn vt_glow_add(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, dd: f32, s2: f32, speed: f32, val: f32, tag: u32) {
  if (val <= 0.0 || dd > 30.0 * s2) { return; }
  let rate = speed / sqrt(s2);
  let reach = sqrt(30.0 - dd / s2) / rate;
  if (ts + reach <= s.t0 || ts - reach >= s.t1) { return; }
  let v = val * exp(-0.5 * dd / s2) / (6.283185307 * s2);
  var at = 0u;
  var count = 0u;
  var best = 1e30;
  for (var j = 0u; j < (*hits).glows; j++) {
    let held = (*hits).glow[j].tag;
    if (held != tag && (min(held, tag) < VT_GLOW_HII || max(held, tag) == VT_GLOW_YOUNG)) { continue; }
    count += 1u;
    let gap = abs((*hits).glow[j].t - ts);
    if (gap < best) { best = gap; at = j; }
  }
  if (count > 0u && (count >= VT_SHARED || (*hits).glows >= 16u)) { (*hits).glow[at].val += v; return; }
  if ((*hits).glows >= 16u) { return; }
  (*hits).glow[(*hits).glows] = VtMarchGlow(ts, rate, v, tag, vt_gauss_cdf(s.t0 - ts, 1.0 / rate), s.t0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0);
  (*hits).glows += 1u;
}
// An H II region: its cluster's stars, and from afar its complex's cloud and its lines, a Gaussian of a uniform ball's
// rms width. Neither is narrower than the pixel.
fn vt_hii_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, sys: u32, q: VtPrim, at_prim: u32, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let seat = vt_hii_seat(q);
  if (seat.row == 0u) { vt_sum_glow(hits, s, q.params2, q.rows[1].y, at_prim, oc, dl, ray, lw); return; }
  let row = seat.row;
  let g = vt_tables[row];
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  let soft = 0.25 * fp * fp;
  let core = VT_YOUNG_PC / q.params.y;
  let speed = sqrt(vv);
  vt_glow_add(hits, s, ts, dd, core * core + soft, speed, vt_tables[row + HII_LIGHT].w * vt_tables[row + HII_MAP].w * lw * lw, VT_GLOW_YOUNG);
  let rl = g.x / q.params.y;
  let cell = vt_tables[row + HII_MAP];
  let show = seat.share * select(0.0, 1.0, cell.z > 0.0) * smoothstep(3.0, 6.0, rl / max(fp, 1e-30));
  // What its map found gives way to its summed light as the region gives up its rows.
  let body = mix(vec2f(q.params2.x, q.params2.w), vec2f(0.2 * rl * rl, vt_tables[row + HII_LIGHT].z * g.y * g.z), seat.share);
  vt_glow_add(hits, s, ts, dd, body.x + soft, speed, (1.0 - show) * body.y * lw * lw, VT_GLOW_HII + row);
  let cloud = vt_tables[row + HII_GIANT_GAS];
  if (cloud.x <= 0.0 || show >= 1.0) { return; }
  let giant = vt_tables[row + HII_GIANT] / q.params.y;
  let og = oc - giant.xyz;
  let tg = -dot(og, dl) / vv;
  if (tg < s.t0 || tg >= s.t1) { return; }
  let ng = og + tg * dl;
  let wide2 = giant.w * giant.w + soft;
  let x = 0.5 * dot(ng, ng) / wide2;
  if (x > 8.0) { return; }
  // The field over the cloud, as up close, at a footprint that stands for its mean along the way through.
  let phi = vt_dust_field(vt_sys_row, dust_point(vt_dir_to_local(sys, ray.o) + tg * dl, q.params.w), max(fp, 0.1 * giant.w)).x;
  cloud_screen_add(tg, (1.0 - show) * (1.0 - vt_tables[vt_systems[sys].tables.x + VT_SYS_AFAR].y) * cloud.z * giant.w * giant.w / wide2 * exp(-x) * phi, 0.0);
}

// Regions a node cannot tell apart: their stars and their lines, each a Gaussian as wide as they are spread.
// sum: squared widths of lines and of stars, -, hydrogen light.
fn vt_sum_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, sum: vec4f, stars: f32, at: u32, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  let soft = 0.25 * fp * fp;
  vt_glow_add(hits, s, ts, dd, sum.y + soft, sqrt(vv), stars * lw * lw, VT_GLOW_YOUNG);
  vt_glow_add(hits, s, ts, dd, sum.x + soft, sqrt(vv), sum.w * lw * lw, VT_GLOW_SUM + at);
}

// A cluster under a texel would be hit by one ray and missed by the next: it is widened by half a footprint (its
// distance squared times this) and dimmed as much, so its light is the same.
fn vt_glow_soft(m: mat3x3f, fp: f32) -> f32 {
  return 1.0 / (1.0 + 0.25 / 3.0 * fp * fp * (dot(m[0], m[0]) + dot(m[1], m[1]) + dot(m[2], m[2])));
}
// The ray's origin from a prim's centre. The camera origin and the centre are both known in two parts (host.ts writeOrigin,
// prims.ts fineCentre), and the ray starts near the origin, so nothing is lost beside a galaxy's size.
fn vt_from_centre(sys: u32, ray_o: vec3f, q: VtPrim) -> vec3f {
  let at = VT_FRAME_PLACES + 2u * sys;
  return (vt_tables[at].xyz - q.centre) + (vt_tables[at + 1u].xyz - q.rows[0]) + vt_dir_to_local(sys, ray_o);
}
fn vt_prim_one(hits: ptr<function, VtMarchHits>, s: VtSpan, ray: VtRay, sys: u32, q: VtPrim, kind: u32, at_prim: u32, ol: vec3f, dl: vec3f, lw: f32) {
  if (kind == VT_PRIM_HII) {
    vt_hii_glow(hits, s, sys, q, at_prim, ol - q.centre, dl, ray, lw);
    return;
  }
  if (kind == VT_PRIM_SUM) {
    vt_sum_glow(hits, s, q.params, q.rows[1].y, at_prim, ol - q.centre, dl, ray, lw);
    return;
  }
  if (kind == VT_PRIM_PN) { pn_glow(hits, s, q, vt_from_centre(sys, ray.o, q), dl, ray, lw); return; }
  if (kind == VT_PRIM_SHELL) { rm_shell(hits, s, q, vt_from_centre(sys, ray.o, q), dl, ray, lw); return; }
  if (kind == VT_PRIM_CLOUD) { cloud_screen_meet(s, ray, sys, q, ol, dl, lw); return; }
  if (kind != VT_PRIM_CLUSTER) { return; }
  let m = q.rows;
  let oc = ol - q.centre;
  let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
  let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
  let vv = max(dot(v, v), 1e-30);
  let ts = -dot(u0, v) / vv;
  let wq = u0 + ts * v;
  let soft = vt_glow_soft(m, (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw);
  let side2 = dot(wq, wq);
  let qq = side2 * soft;
  if (qq > 30.0) { return; }
  // Large complexes span many nodes and can surround the camera: each
  // span takes the part of the chord inside it.
  let rate = sqrt(vv);
  let reach = sqrt(30.0 - qq) / rate;
  if (ts + reach <= s.t0 || ts - reach >= s.t1 || (*hits).glows >= 16u) { return; }
  let g = lw * lw * pow(abs(determinant(m)), 0.6666666667) / 12.566370614;   // 1 / (4 pi sigma^2), world units
  let end = q.params2.y;
  (*hits).glow[(*hits).glows] = VtMarchGlow(ts, rate,
    q.params.x * soft * length(dl) * exp(-0.5 * qq) / rate * lw * lw, u32(q.params.y), vt_gauss_cdf(s.t0 - ts, 1.0 / rate),
    s.t0, q.params.z * length(dl) / rate, sqrt(side2 + 1.0), sqrt(max(end - side2, 0.0)), 1.0 / (end + 1.0), g, q.params.w * g);
  (*hits).glows += 1u;
}
// The span's clouds (t-ordered) and the clusters whose light it crosses.
fn vt_prims_march(s: VtSpan, ray: VtRay, hits: ptr<function, VtMarchHits>) {
  screen_count = 0u;
  (*hits).glows = 0u;
  (*hits).nebs = 0u;
  // #place prims_begin
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_prim_range(s.node[k]);
    if (pr.y == 0u) { continue; }
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    var n_open = 0u;
    let direct = pr.y <= 8u;
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      // #count prim_met
      if (!direct && kind == VT_PRIM_GROUP) { i += vt_group_miss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fp_rate, lw, 0xFFFFFFFFu); continue; }
      // #place prim_glow
      if (direct || n_open >= VT_OPEN_MAX) {
        vt_prim_one(hits, s, ray, sys, q, kind, pr.x + i, ol, dl, lw);
        continue;
      }
      if (kind != VT_PRIM_CAVITY) { n_open = vt_open_push(n_open, vt_prim_ord(q, 0u, i), pr.x + i); }
    }
    for (var m = 0u; m < n_open; m++) {
      let slot = vt_open[m] & 0xFFFFFu;
      let q = vt_prims_buf[slot];
      vt_prim_one(hits, s, ray, sys, q, q.kind_flags & 0xFFu, slot, ol, dl, lw);
    }
  }
}
