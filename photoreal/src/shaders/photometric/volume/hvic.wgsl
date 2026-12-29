// Receiver-to-source axes, mean-one HG. Double-buffered per-bank channels on
// the volume tree (2 banks x [ranges, sources, lut, 4 systems x 80x80x6 x 60 B];
// total HVIC GPU allocation 39.59 MB < 40 MB). Solved completely into the
// inactive bank before atomic scene/band swap (zero post-load settling).
var<private> hv_primary: bool = true;
var<private> hv_columns: bool = false;
const HV_SIDE = 80u;
const HV_N = 38400u;          // 80 * 80 * 6
const HV_STRIDE = 15u;        // 60 bytes per packed record
const HV_BANK_WORDS = 2304000u; // 4 * 38400 * 15 u32 per generation bank
const HV_SOURCES = 16384u;    // catalogue sources per bank
const HV_LUT_N = 8385u;       // 129 * 65 spherical-cap LUT entries per bank

struct HvSource { pos: vec4f, packet: vec4f }
struct HvOrder {
  a_j: u32, b_j: u32, sum_j: u32, kappa: f32,
  a_f: u32, b_f: u32, sum_f: u32, err: f32,
}
struct HvData {
  // params: x=activeBank (0,1,or 0xffffffff), y=activeSystems, z=buildSys, w=reuseCut
  params: vec4u,
  // build: x=buildBank (0 or 1), y=sliceStart, z=sliceCount, w=0xffffffff
  build: vec4u,
  reserved: vec4u,
  ranges: array<vec4f, 8>,        // 2 banks x 4 systems (128 B)
  sources: array<HvSource, 32768>,// 2 banks x 16384 x 32 B (1.05 MB)
  lut: array<vec4f, 16770>,       // 2 banks x 8385 x 16 B (268 KB)
  owners: array<u32, 16384>,      // build-only staging (65.5 KB)
  sigma: array<u32, 2097152>,     // 256 x 256 x 64 f16 (8.39 MB)
  stars: array<u32, 2097152>,     // 256 x 256 x 32 stretched-z RGB998E6 (8.39 MB)
  outer: array<u32, 442368>,      // 24 x 24 x 6 x 128 RGB998E6 (1.77 MB)
  ms: array<HvOrder, 38400>,      // 38400 x 32 B (1.23 MB)
  records: array<u32, 4608000>,   // 2 banks x 4 systems x 38400 x 15 u32 (18.43 MB)
}
@group(0) @binding(34) var<storage, read_write> hv: HvData;

const HV_RATE = vec3f(32., 32., 128.);
const HV_ORIGIN = vec3f(128., 128., 32.);
const HV_Y = vec3f(.213, .715, .072);

// 9-bit R, 9-bit G, 8-bit B, 6-bit shared exponent (bias 20):
// covers [2^-20, 2^43] (~1e-6 .. 8e12) with 0.2% R/G and 0.4% B precision.
fn hv_encode_rgb(j: vec3f) -> u32 {
  let c = max(j, vec3f(0.));
  let m = max(max(c.x, c.y), c.z);
  if (m <= 1e-18) { return 0u; }
  let e = clamp(ceil(log2(m)) + 20., 0., 63.);
  let sc = exp2(20. - e);
  let r = u32(clamp(round(c.x * (511. * sc)), 0., 511.));
  let g = u32(clamp(round(c.y * (511. * sc)), 0., 511.));
  let b = u32(clamp(round(c.z * (255. * sc)), 0., 255.));
  return r | (g << 9u) | (b << 18u) | (u32(e) << 26u);
}
fn hv_decode_rgb(u: u32) -> vec3f {
  if (u == 0u) { return vec3f(0.); }
  let sc = exp2(f32(u >> 26u) - 20.);
  return vec3f(f32(u & 511u) / 511., f32((u >> 9u) & 511u) / 511., f32((u >> 18u) & 255u) / 255.) * sc;
}

fn hv_oct(d: vec3f) -> vec2f {
  var p = d.xy / max(dot(abs(d), vec3f(1.)), 1e-12);
  if (d.z < 0.) { p = (1. - abs(p.yx)) * select(vec2f(-1.), vec2f(1.), p >= vec2f(0.)); }
  return p;
}
fn hv_unoct(p: vec2f) -> vec3f {
  var d = vec3f(p, 1. - abs(p.x) - abs(p.y));
  let t = max(-d.z, 0.);
  d.x += select(t, -t, d.x >= 0.);
  d.y += select(t, -t, d.y >= 0.);
  return normalize(d);
}
fn hv_pack_axis_r(mu: vec3f, R: f32) -> u32 {
  let o = clamp(hv_oct(mu) * .5 + .5, vec2f(0.), vec2f(1.));
  let ox = u32(round(o.x * 1023.));
  let oy = u32(round(o.y * 1023.));
  let r = u32(round(clamp(R, 0., 1.) * 4095.));
  return ox | (oy << 10u) | (r << 20u);
}
fn hv_unpack_axis_r(w: u32) -> vec4f {
  let ox = f32(w & 1023u) / 1023. * 2. - 1.;
  let oy = f32((w >> 10u) & 1023u) / 1023. * 2. - 1.;
  let r = f32(w >> 20u) / 4095.;
  return vec4f(hv_unoct(vec2f(ox, oy)), r);
}

// Stretched z-grid for 256 x 256 x 32 stellar emission:
// exact 1/128 vertical spacing across |z| < 0.0625 (16 midplane slices),
// 1/64 in [0.0625, 0.125] (8 slices), 1/32 in [0.125, 0.25] (8 slices).
fn hv_star_z(iz: u32) -> vec2f {
  let s = select(-1., 1., iz >= 16u);
  let b = select(15u - iz, iz - 16u, iz >= 16u);
  if (b < 8u) { return vec2f(s * (f32(b) + .5) / 128., 1. / 128.); }
  if (b < 12u) { return vec2f(s * (.0625 + (f32(b - 8u) + .5) / 64.), 1. / 64.); }
  return vec2f(s * (.125 + (f32(b - 12u) + .5) / 32.), 1. / 32.);
}
fn hv_star_iz(z: f32) -> u32 {
  let az = abs(z);
  var b = 0u;
  if (az < .0625) { b = min(7u, u32(az * 128.)); }
  else if (az < .125) { b = 8u + min(3u, u32((az - .0625) * 64.)); }
  else { b = 12u + min(3u, u32((az - .125) * 32.)); }
  return select(15u - b, 16u + b, z >= 0.);
}
fn hv_star_at(ix: u32, iy: u32, z: f32) -> vec3f {
  let iz = hv_star_iz(z);
  return hv_decode_rgb(hv.stars[ix + 256u * (iy + 256u * iz)]);
}
fn hv_cell(i: vec3u) -> f32 {
  return unpack2x16float(hv.sigma[i.x / 2u + 128u * (i.y + 256u * i.z)])[i.x & 1u];
}

// One invocation for two adjacent density cells. Eye and incident use the
// same gas maps, GAMER, clumping, cavity, solar wall and halo via vt_sample.
fn hv_medium(s: u32, p: vec3f) -> f32 {
  let root = vt_root_node(s, p);
  if (root == VT_NONE) { return 0.; }
  var span: VtSpan;
  span.n = 1u;
  span.node[0] = root;
  span.sys[0] = s;
  let world = vt_systems[s].view_from_local * vec4f(p, 1.);
  let lw = vt_local_per_world(s);
  let fp = 1. / 128.;
  let x = vt_sample(span, world, fp / lw, VT_DUST | VT_GAMER);
  var k = (dot(x.kappa, vec4f(1.)) + x.kappa_clumped + x.kappa_halo) / lw;
  let pr = vt_prim_range(root);
  for (var j = 0u; j < pr.y; j++) {
    let q = vt_prims_buf[pr.x + j];
    if ((q.kind_flags & 255u) != VT_PRIM_CLOUD) { continue; }
    let v = (p - q.centre) * q.rows;
    let r2 = dot(v, v);
    if (r2 < 30.) {
      let m = q.rows;
      let big = inverseSqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
      let fine = max(fp, .02 * big);
      let pair = dust_pair(p, vec2f(fine, max(fine, min(2. * big, q.params.y))));
      k += q.params.x * .39894228 * exp(-.5 * r2) * pair.x / max(pair.y, .001);
    }
  }
  return clamp(k * vt_tables[0].w, 0., 65504.);
}

// Sample the exact eye face-on star map t_star at 1/32 resolution for the
// dispersed stellar continuum (clusters & H II enter as discrete caps).
fn hv_star_eval(s: u32, p: vec3f, dz: f32) -> vec3f {
  let r = clips[s].cfg.w;
  let n = f32(textureDimensions(t_star).x);
  let uv = (p.xy / r + 1.) * .5;
  var surf = vec2f(0.);
  if (all(uv >= vec2f(0.)) && all(uv <= vec2f(1.))) {
    let lod = log2(max((1. / 32.) * n / (2. * r), 1.));
    let m = textureSampleLevel(t_star, s_star, uv, i32(s), lod).x;
    surf = vec2f(m, m);
  }
  return stellar_emissivity(p, 1. / 32., dz, surf);
}

// Sliced by z (build.y = z0, build.z = zCount) for zero-hitch incremental build.
@compute @workgroup_size(8, 8)
fn hv_grid(@builtin(global_invocation_id) id: vec3u) {
  let s = hv.params.z;
  let z0 = hv.build.y;
  let iz = z0 + id.z;
  if (id.x >= 128u || id.y >= 256u || iz >= 64u) { return; }
  let index = id.x + 128u * (id.y + 256u * iz);
  if (z0 == 0u) {
    let b = hv.build.x;
    let rb = b * 4u;
    let sb = b * HV_SOURCES;
    let local_idx = id.x + 128u * (id.y + 256u * id.z);
    let packet = u32(hv.ranges[rb + s].x) + local_idx;
    if (packet < u32(hv.ranges[rb + s].y)) {
      let q = hv.sources[sb + packet];
      let j = q.packet.x;
      let n = vt_root_node(s, q.pos.xyz);
      var owner = VT_NONE;
      if (n != VT_NONE) { owner = vt_locate(s, n, q.pos.xyz, vt_systems[s].root_lo.w + 4); }
      hv.owners[packet] = owner;
      hv.sources[sb + packet].packet = vec4f(j, cluster_sed[2u * u32(j) + 1u].xyz);
    }
  }
  stellar_sys = s;
  hv_columns = true;
  vt_load(s);
  let p = (vec3f(vec3u(2u * id.x, id.y, iz)) + .5 - HV_ORIGIN) / HV_RATE;
  let p1 = p + vec3f(1. / 32., 0., 0.);
  hv.sigma[index] = pack2x16float(vec2f(hv_medium(s, p), hv_medium(s, p1)));
  if ((iz & 1u) == 0u) {
    let izs = iz >> 1u;
    let zdz = hv_star_z(izs);
    let q0 = vec3f(p.xy, zdz.x);
    let q1 = vec3f(p1.xy, zdz.x);
    let base = 2u * id.x + 256u * (id.y + 256u * izs);
    hv.stars[base] = hv_encode_rgb(hv_star_eval(s, q0, zdz.y));
    hv.stars[base + 1u] = hv_encode_rgb(hv_star_eval(s, q1, zdz.y));
  }
}

// Uniform spherical cap average of mean-one HG.
@compute @workgroup_size(8, 8)
fn hv_lut(@builtin(global_invocation_id) id: vec3u) {
  if (id.x > 128u || id.y > 64u) { return; }
  let u = f32(id.x) / 64. - 1.;
  let a = f32(id.y) / 64.;
  let g = vt_tables[2].xyz;
  var y = vec3f(1.);
  var gl = g;
  var prev = vec2f(1.);
  var cur = vec2f(u, a);
  for (var i = 1; i <= 32; i++) {
    let l = f32(i);
    let next = ((2. * l + 1.) * vec2f(u, a) * cur - l * prev) / (l + 1.);
    y += gl * cur.x * (prev.y - next.y) / max(1. - a, 1e-6);
    gl *= g;
    prev = cur;
    cur = next;
  }
  if (id.y == 64u) { y = vec3f(vt_hg(u, g.x), vt_hg(u, g.y), vt_hg(u, g.z)); }
  hv.lut[hv.build.x * HV_LUT_N + id.x + 129u * id.y] = vec4f(y, 0.);
}
fn hv_cap(bank: u32, c: f32, a: f32) -> vec3f {
  let uv = clamp(vec2f(c + 1., a) * 64., vec2f(0.), vec2f(128., 64.));
  let ij = min(vec2u(uv), vec2u(127u, 63u));
  let k = bank * HV_LUT_N + ij.x + 129u * ij.y;
  let t = uv - vec2f(ij);
  return mix(mix(hv.lut[k], hv.lut[k + 1u], t.x), mix(hv.lut[k + 129u], hv.lut[k + 130u], t.x), t.y).xyz;
}

fn hv_inside(x: vec3f) -> bool { return all(x >= vec3f(0.)) && all(x < 2. * HV_ORIGIN); }
struct HvInterval { j: vec3f, tr: vec3f }
fn hv_shell(s: u32, p: vec3f, d: vec3f, start: f32, end: f32) -> HvInterval {
  let v = d * HV_RATE;
  let step = 1. / max(abs(v.x), max(abs(v.y), abs(v.z)));
  var t = start;
  var tr = vec3f(1.);
  var j = vec3f(0.);
  for (var i = 0; i < 392 && t < end; i++) {
    let ds = min(step, end - t);
    let q = p + d * (t + .5 * ds);
    let x = q * HV_RATE + HV_ORIGIN;
    if (!hv_inside(x)) { break; }
    let ci = vec3u(x);
    let sig = hv_cell(ci);
    let st = hv_star_at(ci.x, ci.y, q.z);
    let tau = sig * ds * vt_tables[0].xyz;
    let T = exp(-tau);
    j += st * tr * ds * select((1. - T) / max(tau, vec3f(1e-6)), 1. - .5 * tau, tau < vec3f(.001));
    tr *= T;
    if (max(tr.x, max(tr.y, tr.z)) < 1e-4) { break; }
    t += ds;
  }
  return HvInterval(j, tr);
}
fn hv_dir(i: vec2u, n: f32) -> vec3f {
  let u = 1. - (2. * f32(i.y) + 1.) / n;
  let a = 3.14159265 * (f32(i.x) + .5) / n;
  return vec3f(sqrt(max(0., 1. - u * u)) * vec2f(cos(a), sin(a)), u);
}

// Resolve both endpoints of the shadow, with early exit once completely
// opaque (tau > 14 in V -> transmittance < 1e-6).
fn hv_sigma(s: u32, p: vec3f) -> f32 {
  let x = p * HV_RATE + HV_ORIGIN;
  if (!hv_inside(x)) { return 0.; }
  return hv_cell(vec3u(x));
}
fn hv_tau(s: u32, p: vec3f, v: vec3f) -> f32 {
  let len = length(v);
  let rate = abs(v) * HV_RATE;
  let m = max(rate.x, max(rate.y, rate.z));
  let steps = u32(clamp(ceil(m), 4., 64.));
  let edge = min(.25, 2. / max(m, 1e-7));
  var t = 0.;
  for (var i = 0u; i < 4u; i++) {
    let f = (f32(i) + .5) * (.25 * edge);
    t += hv_sigma(s, p + v * f) + hv_sigma(s, p + v * (1. - f));
  }
  var total = len * (.25 * edge * t);
  let min_k = max(min(vt_tables[0].x, min(vt_tables[0].y, vt_tables[0].z)), .1);
  let cap = 15. / min_k;
  if (total >= cap) { return total; }
  let ds = (1. - 2. * edge) / f32(steps);
  let step_w = len * ds;
  for (var i = 0u; i < steps; i++) {
    total += step_w * hv_sigma(s, p + v * (edge + (f32(i) + .5) * ds));
    if (total >= cap) { return total; }
  }
  return total;
}

fn hv_height(i: u32) -> f32 {
  return array<f32, 6>(-.12, -.026, -.004, .004, .026, .12)[i];
}
fn hv_edge_z(i: u32) -> f32 {
  return array<f32, 7>(-.25, -.0625, -.015625, 0., .015625, .0625, .25)[i];
}
fn hv_width(z: u32) -> f32 {
  return array<f32, 6>(.1875, .046875, .015625, .015625, .046875, .1875)[z];
}

// Piecewise-linear 80x80 receiver lattice: central 72x72 columns have uniform
// pitch 0.050 covering [-1.775, +1.775] (includes the spiral lanes and Sun);
// outer 4 columns per side span 1.775..3.20 with pitch 0.35625.
fn hv_axis_1d(i: u32) -> f32 {
  let q = f32(i) - 39.5;
  return q * .05 + sign(q) * max(abs(q) - 35.5, 0.) * (.35625 - .05);
}
fn hv_xy(ij: vec2u) -> vec2f {
  let q = vec2f(ij) - 39.5;
  return q * .05 + sign(q) * max(abs(q) - 35.5, vec2f(0.)) * (.35625 - .05);
}
fn hv_uv(p: vec2f) -> vec2f {
  let u = min(abs(p) * 20., vec2f(35.5)) + max(abs(p) - 1.775, vec2f(0.)) * (1. / .35625);
  return clamp(39.5 + sign(p) * u, vec2f(0.), vec2f(78.99999));
}
fn hv_edge_x(i: u32) -> f32 {
  if (i == 0u) { return hv_axis_1d(0u) - .5 * .35625; }
  if (i >= HV_SIDE) { return hv_axis_1d(HV_SIDE - 1u) + .5 * .35625; }
  return .5 * (hv_axis_1d(i - 1u) + hv_axis_1d(i));
}
fn hv_position(i: u32) -> vec3f {
  let col = i / 6u;
  return vec3f(hv_xy(vec2u(col % HV_SIDE, col / HV_SIDE)), hv_height(i % 6u));
}
fn hv_receiver(p: vec3f) -> f32 {
  let f = clamp(p * HV_RATE + HV_ORIGIN - vec3f(.5, .5, 0.), vec3f(0.), vec3f(254., 254., 63.));
  let i = vec3u(f);
  let a = fract(f.xy);
  return mix(mix(hv_cell(i), hv_cell(i + vec3u(1u, 0u, 0u)), a.x),
    mix(hv_cell(i + vec3u(0u, 1u, 0u)), hv_cell(i + vec3u(1u, 1u, 0u)), a.x), a.y);
}
fn hv_owner(s: u32, p: vec3f) -> u32 {
  return s * HV_N;
}

@compute @workgroup_size(64)
fn hv_outer(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let s = hv.params.z;
  let iz = hv.build.y + id.z;
  if (iz >= 6u) { return; }
  let p = vec3f((vec2f(id.xy) - 11.5) / 3.75, hv_height(iz));
  for (var i = lane; i < 128u; i += 64u) {
    var f = vec3f(0.);
    let side = select(2u, 4u, i >= 48u && i < 80u);
    for (var j = 0u; j < side * side; j++) {
      let d = hv_dir(side * vec2u(i % 16u, i / 16u) + vec2u(j % side, j / side), 8. * f32(side));
      f += hv_shell(s, p, d, .16, 14.).j;
    }
    hv.outer[(id.x + 24u * id.y + 576u * iz) * 128u + i] = hv_encode_rgb(f / f32(side * side));
  }
}
fn hv_far(s: u32, p: vec3f, z: u32, i: u32) -> vec3f {
  let uv = clamp(p.xy * 3.75 + 11.5, vec2f(0.), vec2f(22.99999));
  let k = (u32(uv.x) + 24u * u32(uv.y) + 576u * z) * 128u + i;
  let t = fract(uv);
  return mix(
    mix(hv_decode_rgb(hv.outer[k]), hv_decode_rgb(hv.outer[k + 128u]), t.x),
    mix(hv_decode_rgb(hv.outer[k + 3072u]), hv_decode_rgb(hv.outer[k + 3200u]), t.x),
    t.y
  );
}

struct HvCandidate { power: f32, id: u32, tau: f32 }
alias HvBest = array<HvCandidate, 4>;
fn hv_rank(best: ptr<function, HvBest>, item: HvCandidate) {
  var q = item;
  for (var i = 0u; i < 4u; i++) {
    let b = (*best)[i];
    if (q.power > b.power || (q.power == b.power && q.id < b.id)) {
      (*best)[i] = q;
      q = b;
    }
  }
}
// 4 azimuth sectors x (RGB flux + luminance-weighted first moment)
alias HvBins = array<vec3f, 8>;
var<workgroup> hv_part: array<HvBins, 64>;
var<workgroup> hv_top: array<HvBest, 64>;

fn hv_flux(q: HvSource, v: vec3f, tau: f32) -> vec3f {
  return q.packet.yzw * exp(-vt_tables[0].xyz * tau) / (12.5663706 * max(dot(v, v) + q.pos.w * q.pos.w, 1e-12));
}
fn hv_cos(v: vec3f, r: f32) -> f32 { return length(v) * inverseSqrt(max(dot(v, v) + r * r, 1e-20)); }
fn hv_axis(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-20)); }
fn hv_bin(a: ptr<function, HvBins>, f: vec3f, d: vec3f, c: f32) {
  let k = select(select(2u, 3u, d.x >= 0.), select(1u, 0u, d.x >= 0.), d.y >= 0.);
  let w = dot(f, HV_Y);
  (*a)[k] += f;
  (*a)[k + 4u] += w * .5 * (1. + c) * d;
}
fn hv_reduce_bins(lane: u32) {
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    workgroupBarrier();
    if (lane < stride) {
      for (var k = 0u; k < 8u; k++) { hv_part[lane][k] += hv_part[lane + stride][k]; }
    }
  }
  workgroupBarrier();
}

// Sliced by receiver index (build.y = startProbe, build.z = count).
// Writes sigma, 4 caps, and 4 HG lobes directly into buildBank (no HvRaw).
@compute @workgroup_size(64)
fn hv_gather(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let raw_n = hv.build.y + group.x;
  let n = min(raw_n, HV_N - 1u);
  let s = hv.params.z;
  let p = hv_position(n);
  var diff_bins: HvBins;
  for (var j = lane; j < 128u; j += 64u) {
    let h = (j % 4u) * 4u + (j / 4u) % 4u + 16u * (j / 16u);
    let d = hv_dir(vec2u(h % 16u, h / 16u), 8.);
    let a = hv_shell(s, p, d, 0., .04);
    let b = hv_shell(s, p, d, .04, .16);
    let f = (a.j + a.tr * (b.j + b.tr * hv_far(s, p, n % 6u, h))) / 128.;
    hv_bin(&diff_bins, f, d, 1.);
  }
  hv_part[lane] = diff_bins;
  hv_reduce_bins(lane);
  var sector: HvBins;
  if (lane == 0u) { sector = hv_part[0]; }
  workgroupBarrier();

  var pkt_bins: HvBins;
  var best: HvBest;
  var incumbent = vec4u(0u);
  if (hv.params.w != 0u && hv.params.x != 0xffffffffu) {
    let start = hv.params.x * HV_BANK_WORDS + (s * HV_N + n) * HV_STRIDE + 2u;
    for (var j = 0u; j < 4u; j++) { incumbent[j] = hv.records[start + j] & 65535u; }
  }
  let build_b = hv.build.x;
  let sb = build_b * HV_SOURCES;
  let p0 = u32(hv.ranges[build_b * 4u + s].x);
  let p1 = u32(hv.ranges[build_b * 4u + s].y);
  for (var j = p0 + lane; j < p1; j += 64u) {
    let q = hv.sources[sb + j];
    if (dot(q.packet.yzw, vec3f(1.)) <= 0.) { continue; }
    let v = q.pos.xyz - p;
    let tau = hv_tau(s, p, v);
    let f = hv_flux(q, v, tau);
    let d = hv_axis(v);
    let c = hv_cos(v, q.pos.w);
    hv_bin(&pkt_bins, f, d, c);
    let owner = hv.owners[j];
    if (owner != VT_NONE) {
      let node = vt_nodes[owner];
      let lo = vt_box_lo(node);
      let extent = vt_edge(vt_node_level(node));
      let sep = distance(p, clamp(p, lo, lo + extent));
      let keep = any(incumbent == vec4u(j + 1u));
      let split = max(.16, 4. * q.pos.w);
      let limit = split / select(1., .7, keep);
      if (sep < limit && dot(v, v) < limit * limit) {
        let score = dot(f, HV_Y) * inverseSqrt(dot(v, v) + .00390625);
        hv_rank(&best, HvCandidate(score / select(1., .7, keep), j + 1u, tau));
      }
    }
  }
  hv_part[lane] = pkt_bins;
  hv_top[lane] = best;
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    workgroupBarrier();
    if (lane < stride) {
      for (var k = 0u; k < 8u; k++) { hv_part[lane][k] += hv_part[lane + stride][k]; }
      for (var k = 0u; k < 4u; k++) { hv_rank(&best, hv_top[lane + stride][k]); }
      hv_top[lane] = best;
    }
  }
  if (lane != 0u || raw_n >= HV_N) { return; }
  pkt_bins = hv_part[0];

  // Persistent catalogue ID order makes debit order independent of hysteresis.
  for (var j = 1u; j < 4u; j++) {
    let c = best[j];
    if (c.id == 0u) { break; }
    var i = j;
    while (i > 0u && best[i - 1u].id > c.id) { best[i] = best[i - 1u]; i--; }
    best[i] = c;
  }

  // Total direct incident RGB & 3D dipole (before cap debit) seed 3D P1 MS.
  var direct_rgb = vec3f(0.);
  var direct_mom = vec3f(0.);
  for (var j = 0u; j < 4u; j++) {
    direct_rgb += sector[j] + pkt_bins[j];
    direct_mom += sector[4u + j] + pkt_bins[4u + j];
  }
  let direct_lum = max(dot(direct_rgb, HV_Y), 1e-20);
  let direct_dip = clamp(direct_mom / direct_lum, vec3f(-1.), vec3f(1.));

  // Volume-averaged cell opacity over [edgeX[ix], edgeX[ix+1]] x [edgeY[iy], edgeY[iy+1]] x [edgeZ[z], edgeZ[z+1]].
  let z = n % 6u;
  let col = n / 6u;
  let ix = col % HV_SIDE;
  let iy = col / HV_SIDE;
  let x0 = hv_edge_x(ix); let x1 = hv_edge_x(ix + 1u);
  let y0 = hv_edge_x(iy); let y1 = hv_edge_x(iy + 1u);
  let z0 = hv_edge_z(z);
  let steps = u32(round(128. * hv_width(z)));
  var kappa = 0.;
  for (var sx = 0u; sx < 2u; sx++) {
    let xx = mix(x0, x1, (f32(sx) + .5) * .5);
    for (var sy = 0u; sy < 2u; sy++) {
      let yy = mix(y0, y1, (f32(sy) + .5) * .5);
      for (var sz = 0u; sz < steps; sz++) {
        kappa += hv_sigma(s, vec3f(xx, yy, z0 + (f32(sz) + .5) / 128.));
      }
    }
  }
  hv.ms[n] = HvOrder(
    hv_encode_rgb(direct_rgb), 0u, 0u, kappa / f32(4u * steps),
    pack4x8snorm(vec4f(direct_dip, 0.)), 0u, 0u, 0.
  );

  // Debit selected finite caps from the 4 azimuth sectors, then pack directly into buildBank.
  let base = hv.build.x * HV_BANK_WORDS + (s * HV_N + n) * HV_STRIDE;
  hv.records[base] = bitcast<u32>(hv_receiver(p));
  hv.records[base + 1u] = 0u;
  hv.records[base + 14u] = 0u;
  for (var k = 0u; k < 4u; k++) {
    let slot = best[k];
    hv.records[base + 2u + k] = slot.id | (pack2x16float(vec2f(0., slot.tau)) & 0xffff0000u);
    if (slot.id > 0u) {
      let q = hv.sources[sb + slot.id - 1u];
      let v = q.pos.xyz - p;
      let debit = -hv_flux(q, v, slot.tau);
      hv_bin(&pkt_bins, debit, hv_axis(v), hv_cos(v, q.pos.w));
    }
  }
  for (var j = 0u; j < 4u; j++) {
    let f = max(vec3f(0.), sector[j] + pkt_bins[j]);
    let w = max(1e-20, dot(f, HV_Y));
    let mom = sector[4u + j] + pkt_bins[4u + j];
    let R = clamp(length(mom) / w, 0., 1.);
    let mu = hv_axis(mom);
    let k = base + 6u + 2u * j;
    hv.records[k] = hv_encode_rgb(f);
    hv.records[k + 1u] = hv_pack_axis_r(mu, R);
  }
}

// 3D P1/HG transverse-exchange multiple scattering across the 80x80x6 lattice.
// Order 0 (first_order=true) uses exact (k, albedo) and unit-mean HG dipole
// phase from the direct field; higher orders (1..9) use van de Hulst similarity
// scaling k' = k(1-a*g), a' = a(1-g)/(1-a*g) to prevent isotropic over-trapping
// inside narrow dust lanes while preserving exact unit phase normalization.
fn hv_ms_phase(f: vec3f, d: vec3f, g: vec3f) -> vec3f {
  let l = length(f);
  if (l <= 1e-4) { return vec3f(1.); }
  return hv_hg(dot(f / l, d), min(l, .65) * g);
}
fn hv_order_step(idx: u32, even: bool, first_order: bool) {
  if (idx >= HV_N) { return; }
  let z = idx % 6u;
  let col = idx / 6u;
  let ix = col % HV_SIDE;
  let iy = col / HV_SIDE;
  let x0 = hv_axis_1d(ix);
  let y0 = hv_axis_1d(iy);
  let z0 = hv_height(z);
  let k_raw = vt_tables[0].xyz;
  let a_raw = vt_tables[1].xyz;
  let gg = vt_tables[2].xyz;
  let denom = max(vec3f(1e-6), 1. - a_raw * gg);
  let k_ext = select(k_raw * denom, k_raw, first_order);
  let alb = select(a_raw * (1. - gg) / denom, a_raw, first_order);
  let mu4 = array<f32, 4>(.069431844, .330009478, .669990522, .930568156);
  let w4 = array<f32, 4>(.173927423, .326072577, .326072577, .173927423);

  let self_ord = hv.ms[idx];
  let self_j = hv_decode_rgb(select(self_ord.b_j, self_ord.a_j, even));
  let self_f = unpack4x8snorm(select(self_ord.b_f, self_ord.a_f, even)).xyz;
  let self_k = self_ord.kappa;

  var vJ = vec3f(0.);
  var vF = vec3f(0.);
  var escape = vec3f(0.);

  for (var h = 0u; h < 4u; h++) {
    let m = mu4[h];
    let wm = w4[h] * .125; // 0.5 / 4 azimuths
    let sr = sqrt(max(0., 1. - m * m));
    for (var a = 0u; a < 4u; a++) {
      let ang = (f32(a) + .5 * f32(h & 1u) + .25) * 1.57079633;
      let rx = sr * cos(ang);
      let ry = sr * sin(ang);
      for (var sg = 0u; sg < 2u; sg++) {
        let rz = select(-m, m, sg == 1u);
        let rdir = vec3f(rx, ry, rz);
        let sx = select(-1, 1, rx >= 0.);
        let sy = select(-1, 1, ry >= 0.);
        let sz = select(-1, 1, rz >= 0.);
        let invx = select(1e30, 1. / rx, abs(rx) > 1e-7);
        let invy = select(1e30, 1. / ry, abs(ry) > 1e-7);
        let invz = select(1e30, 1. / rz, abs(rz) > 1e-7);

        var cx = i32(ix);
        var cy = i32(iy);
        var cz = i32(z);
        var tx = (hv_edge_x(u32(cx + select(0, 1, sx > 0))) - x0) * invx;
        var ty = (hv_edge_x(u32(cy + select(0, 1, sy > 0))) - y0) * invy;
        var tz = (hv_edge_z(u32(cz + select(0, 1, sz > 0))) - z0) * invz;
        let t0 = max(0., min(tx, min(ty, tz)));
        let tau0 = k_ext * (self_k * t0);
        let T0 = exp(-tau0);
        let self_ph = select(vec3f(1.), hv_ms_phase(self_f, rdir, gg), first_order);
        var contrib = self_j * self_ph * (1. - T0);
        var tr = T0;

        for (var step = 0u; step < 20u; step++) {
          if (max(tr.x, max(tr.y, tr.z)) < 1e-4) { break; }
          let tmin = min(tx, min(ty, tz));
          if (tx <= ty && tx <= tz) {
            cx += sx;
            if (cx < 0 || cx >= i32(HV_SIDE)) { break; }
            tx = (hv_edge_x(u32(cx + select(0, 1, sx > 0))) - x0) * invx;
          } else if (ty <= tz) {
            cy += sy;
            if (cy < 0 || cy >= i32(HV_SIDE)) { break; }
            ty = (hv_edge_x(u32(cy + select(0, 1, sy > 0))) - y0) * invy;
          } else {
            cz += sz;
            if (cz < 0 || cz >= 6) { break; }
            tz = (hv_edge_z(u32(cz + select(0, 1, sz > 0))) - z0) * invz;
          }
          let tnext = min(tx, min(ty, tz));
          let ds = max(0., tnext - tmin);
          let l = (u32(cy) * HV_SIDE + u32(cx)) * 6u + u32(cz);
          let ord_l = hv.ms[l];
          let tau = k_ext * (ord_l.kappa * ds);
          let T = exp(-tau);
          let lj = hv_decode_rgb(select(ord_l.b_j, ord_l.a_j, even));
          let lf = unpack4x8snorm(select(ord_l.b_f, ord_l.a_f, even)).xyz;
          let ph = select(vec3f(1.), hv_ms_phase(lf, rdir, gg), first_order);
          contrib += lj * ph * tr * (1. - T);
          tr *= T;
        }
        vJ += wm * contrib;
        vF += wm * dot(contrib, HV_Y) * rdir;
        escape += wm * tr;
      }
    }
  }

  let next_j = vJ * alb;
  let next_lum = max(dot(next_j, HV_Y), 1e-20);
  let next_f = clamp((vF * dot(alb, HV_Y)) / next_lum, vec3f(-1.), vec3f(1.));
  let prev_sum = hv_decode_rgb(self_ord.sum_j);
  let new_sum = prev_sum + next_j;
  let prev_lum = dot(prev_sum, HV_Y);
  let prev_f = unpack4x8snorm(self_ord.sum_f).xyz;
  let sum_f = clamp((prev_f * prev_lum + next_f * dot(next_j, HV_Y)) / max(prev_lum + dot(next_j, HV_Y), 1e-20), vec3f(-1.), vec3f(1.));

  if (even) {
    hv.ms[idx].b_j = hv_encode_rgb(next_j);
    hv.ms[idx].b_f = pack4x8snorm(vec4f(next_f, 0.));
  } else {
    hv.ms[idx].a_j = hv_encode_rgb(next_j);
    hv.ms[idx].a_f = pack4x8snorm(vec4f(next_f, 0.));
  }
  hv.ms[idx].sum_j = hv_encode_rgb(new_sum);
  hv.ms[idx].sum_f = pack4x8snorm(vec4f(sum_f, 0.));
  let t_col = k_ext * self_k * hv_width(z);
  let injected = self_j * t_col;
  let interacted = injected * (1. - escape);
  let err_v = abs(injected - injected * escape - interacted * (1. - alb) - interacted * alb) / max(injected, vec3f(1e-12));
  hv.ms[idx].err = max(max(err_v.x, err_v.y), err_v.z);
}
@compute @workgroup_size(64)
fn hv_ms0(@builtin(global_invocation_id) id: vec3u) { hv_order_step(id.x, true, true); }
@compute @workgroup_size(64)
fn hv_even(@builtin(global_invocation_id) id: vec3u) { hv_order_step(id.x, true, false); }
@compute @workgroup_size(64)
fn hv_odd(@builtin(global_invocation_id) id: vec3u) { hv_order_step(id.x, false, false); }

@compute @workgroup_size(64)
fn hv_pack(@builtin(global_invocation_id) id: vec3u) {
  let n = id.x;
  if (n >= HV_N) { return; }
  let s = hv.params.z;
  let base = hv.build.x * HV_BANK_WORDS + (s * HV_N + n) * HV_STRIDE;
  hv.records[base + 1u] = hv.ms[n].sum_j;
  hv.records[base + 14u] = hv.ms[n].sum_f;
}

fn hv_hg(u: f32, g: vec3f) -> vec3f {
  let v = max(vec3f(1e-6), 1. + g * g - 2. * g * u);
  return (1. - g * g) * inverseSqrt(v) / v;
}
fn hv_depth(t: f32, v: vec3f, delta: vec3f) -> f32 {
  let r = length(v);
  let r0 = length(v + delta);
  return t * mix(r / max(r0, 1e-6), 1., smoothstep(.06, .24, r0));
}
fn hv_near(bank: u32, base: u32, p: vec3f, d: vec3f, delta: vec3f) -> vec3f {
  var sum = vec3f(0.);
  let g = vt_tables[2].xyz;
  let sb = bank * HV_SOURCES;
  for (var k = 0u; k < 4u; k++) {
    let word = hv.records[base + 2u + k];
    let id = word & 65535u;
    if (id == 0u) { continue; }
    let q = hv.sources[sb + id - 1u];
    let v = q.pos.xyz - p;
    let u = dot(hv_axis(v), d);
    let c = hv_cos(v, q.pos.w);
    var ph = hv_hg(u, g);
    if (c < .99999) { ph = hv_cap(bank, u, c); }
    sum += hv_flux(q, v, hv_depth(unpack2x16float(word).y, v, delta)) * ph;
  }
  return sum;
}

fn hv_eval_rec(bank: u32, base: u32, p: vec3f, d: vec3f, delta: vec3f) -> vec3f {
  let g = vt_tables[2].xyz;
  let ms = hv_decode_rgb(hv.records[base + 1u]);
  let md = unpack4x8snorm(hv.records[base + 14u]).xyz;
  var y = ms * hv_ms_phase(md, d, g);
  for (var i = 0u; i < 4u; i++) {
    let k = base + 6u + 2u * i;
    let f = hv_decode_rgb(hv.records[k]);
    let ar = hv_unpack_axis_r(hv.records[k + 1u]);
    y += f * hv_hg(dot(ar.xyz, d), ar.w * g);
  }
  return y + hv_near(bank, base, p, d, delta);
}

// Fast smooth gas opacity at a chord sample using the eye's full-res 2D gas maps
// (no GAMER, no brick fetch). Resolves sub-receiver dust lane barriers directly.
struct HvColGas { a: vec4f, clumped: f32, z0: f32, h: vec4f }
fn hv_gas_col(s: u32, xy: vec2f) -> HvColGas {
  let q = vec3f(xy, 0.);
  let hs = vt_heights(q);
  let gd = vt_gas_direct(s, q, 1. / 128.);
  // gd.d at z=0 is -z_warp / geo.x, so (z - z_warp)/geo.x = z + gd.d (for geo.x=1).
  return HvColGas(gd.a, gd.clumped, -gd.d, hs.h);
}
fn hv_sigma_from_col(c: HvColGas, z: f32) -> f32 {
  let d = z - c.z0;
  let h = c.h;
  let kap = (c.a.x + c.clumped) * vt_sech2(d, h.x)
          + c.a.y * vt_sech2(d, h.y)
          + c.a.z * vt_sech2(d, h.z)
          + c.a.w * vt_expp(d, h.w);
  return max(0., kap) * vt_tables[0].w;
}

fn hv_interp(s: u32, p: vec3f, d: vec3f, bank: u32) -> vec3f {
  let uv = hv_uv(p.xy);
  let offset = hv_owner(s, p);
  let bank_off = bank * HV_BANK_WORDS;
  var z = 0u;
  for (var i = 1u; i < 5u; i++) { if (p.z > hv_height(i)) { z = i; } }
  let f = vec3f(fract(uv), clamp((p.z - hv_height(z)) / (hv_height(z + 1u) - hv_height(z)), 0., 1.));
  let ij0 = vec2u(uv);

  // Sample the 2D gas maps at two points (1/3 and 2/3) along each of the 4
  // horizontal columns -> 8 cheap 2D lookups shared across both z planes.
  var col1: array<HvColGas, 4>;
  var col2: array<HvColGas, 4>;
  for (var c = 0u; c < 4u; c++) {
    let ox = c & 1u;
    let oy = c >> 1u;
    let xxy = hv_xy(ij0 + vec2u(ox, oy));
    col1[c] = hv_gas_col(s, mix(xxy, p.xy, .333333));
    col2[c] = hv_gas_col(s, mix(xxy, p.xy, .666667));
  }

  var sum = vec3f(0.);
  var total = 0.;
  for (var i = 0u; i < 8u; i++) {
    let o = vec3u(i & 1u, (i >> 1u) & 1u, i >> 2u);
    let xy = ij0 + o.xy;
    let n = offset + 6u * (xy.x + HV_SIDE * xy.y) + z + o.z;
    let x = vec3f(hv_xy(xy), hv_height(z + o.z));
    let w = select(1. - f, f, o > vec3u(0u));
    let delta = p - x;
    let c = o.x + 2u * o.y;
    let s1 = hv_sigma_from_col(col1[c], mix(x.z, p.z, .333333));
    let s2 = hv_sigma_from_col(col2[c], mix(x.z, p.z, .666667));
    let tau = min(16., .5 * (s1 + s2) * length(delta));
    let weight = w.x * w.y * w.z * exp(-tau);
    sum += weight * hv_eval_rec(bank, bank_off + n * HV_STRIDE, p, d, delta);
    total += weight;
  }
  return sum / max(1e-20, total);
}

// Where the cache holds the whole scattered light (hv_read's weight is 1).
// Dust that re-emits needs the light groups' absorbed power as well.
fn hv_covers(s: u32, p: vec3f) -> bool {
  return vt_tables[3].w <= 0. && hv.params.x != 0xffffffffu && s < hv.params.y
    && abs(p.z) <= .16 && max(abs(p.x), abs(p.y)) <= 3.;
}
// vt_emit3's scattered light at unit kappa, for a covered point.
fn hv_scatter(s: u32, p: vec3f, dir: vec3f) -> vec3f {
  let fr = vt_tables[0];
  let alb = vt_tables[1];
  if (fr.w <= 0.) { return vec3f(0.); }
  vt_load(s);
  return fr.xyz * fr.w * alb.xyz * alb.w * hv_read(s, p, dir, vec3f(0.));
}

fn hv_read(s: u32, p: vec3f, dir: vec3f, base: vec3f) -> vec3f {
  let cur_bank = hv.params.x;
  if (cur_bank == 0xffffffffu || s >= hv.params.y) { return base; }
  let weight = (1. - smoothstep(.16, .25, abs(p.z))) * (1. - smoothstep(3., 3.2, max(abs(p.x), abs(p.y))));
  if (weight <= 0.) { return base; }
  let d = normalize(vt_dir_to_local(s, dir));
  let lw = vt_local_per_world(s);
  let cur = max(vec3f(0.), hv_interp(s, p, d, cur_bank)) * (lw * lw);
  return mix(base, cur, weight);
}
