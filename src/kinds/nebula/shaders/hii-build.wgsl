// Builds one region's front map from the gas the march draws. Physics and
// constants: makers/galaxy/physics/nebular/front.ts (buildFrontMap); channels and mips:
// kinds/nebula/hii-map.ts (packFrontMap). A 32 x 32 pass fixes the region's mean
// state (radius, dust share, densities), then the full map uses it.
struct HiiJob {
  centre: vec3f, pc: f32,          // star, local units; pc per local unit
  cloud: vec3f, sigma: f32,        // birth cloud from the star, pc
  q49: f32, age: f32, r_max: f32, d2g: f32,
  peak: f32, tau_h: f32, open_x: f32, level: u32,
  n: u32, sys: u32, row_words: u32, giant_peak: f32,
  giant: vec4f,                    // its complex's giant cloud: centre from the star, sigma (pc)
  wide: f32, _pw: f32, spread: f32, plain: f32,          // 1: the solver of the accepted pictures (front.ts, FrontSource.plain)
  gk: array<vec4f, 16>,            // gathered clouds, by row: birthplace (local units) and A; L (local units; 0: none)
  light: array<vec4f, 4>,          // light over today's, at age (i / 15)^2
  blast: array<vec4f, 4>,          // supernovae: time since the first stars (Myr) and how many, in pairs
  past: vec4f,                     // 1 with a history; eddies' pressure per pc and outside pressure, over warm gas; supernova slots
}
@group(0) @binding(0) var<uniform> job: HiiJob;
@group(0) @binding(1) var<storage, read_write> work: array<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<vec2u>;
// Table row 0 of the region, then f, ionised density, density met.
@group(0) @binding(3) var<storage, read_write> state: array<vec4f, 2>;

const HB_N: u32 = 32u;
const HB_S: u32 = 48u;
const HB_INNER: u32 = 16u;         // steps of the full map out to a tenth of the mean front
const HB_RMIN: f32 = 0.05;
const HB_A: f32 = 7.61e-7;         // alphaB pc^3 / 1e49
const HB_CII: f32 = 11.659;        // pc / Myr
const HB_FLASH: f32 = 3068.0;
const HB_PUSH: f32 = 121.24;         // light and wind of 1e49 photons/s at 1 pc, as ionised atoms per cm^3 of the same pressure
const HB_BLAST: f32 = 27650.6;    // momentum of a supernova, a steradian, over cII, as H per cm^3 pc^3
const HB_HOT: f32 = 306.81;          // pc / Myr, sound in hot gas
const HB_FILL: f32 = 0.05;          // radians, never under HB_FILL_TEXELS
const HB_FILL_TEXELS: f32 = 0.9;
const HB_REACH: f32 = 2.6;
const HB_WORK0: u32 = 49152u;      // 32 x 32 x 48

fn hb_oct(u: vec2f) -> vec3f {
  let f = 2.0 * u - 1.0;
  let z = 1.0 - abs(f.x) - abs(f.y);
  let s = select(vec2f(-1.0), vec2f(1.0), f >= vec2f(0.0));
  return vec3f(select((1.0 - abs(f.yx)) * s, f, z >= 0.0), z);
}
fn hb_solid(i: vec2u, n: u32) -> f32 {
  let q = hb_oct((vec2f(i) + 0.5) / f32(n));
  return pow(dot(q, q), -1.5);
}
// Solid angle of a texel over 4 pi (hb_solid averages pi over the square).
fn hb_share(i: vec2u, n: u32) -> f32 { return hb_solid(i, n) / (3.14159265 * f32(n * n)); }
fn hb_wrap(p: vec2i, n: i32) -> vec2u {
  var q = p;
  if (q.x < 0) { q = vec2i(-1 - q.x, n - 1 - q.y); } else if (q.x >= n) { q = vec2i(2 * n - 1 - q.x, n - 1 - q.y); }
  if (q.y < 0) { q = vec2i(n - 1 - q.x, -1 - q.y); } else if (q.y >= n) { q = vec2i(n - 1 - q.x, 2 * n - 1 - q.y); }
  return vec2u(q);
}
// H per cm^3 at r pc along d, over a patch `width` pc across.
fn hb_gas(d: vec3f, r: f32, width: f32) -> f32 {
  let gk = gk_move(job.centre + d * (r / job.pc), width / job.pc);
  let at = job.centre + d * (r / job.pc);
  let pl = gk.p;
  let fpl = gk.stretch * width / job.pc;
  let gh = vt_gas_direct_with_heights(job.sys, pl, fpl);
  let g = gh.gd;
  let h = gh.hs.h;
  let disc = vec4f(g.a.x * vt_sech2(g.d, h.x), g.a.y * vt_sech2(g.d, h.y), g.a.z * vt_sech2(g.d, h.z), g.a.w * vt_expp(g.d, h.w));
  let o = (d * r - job.cloud) / job.sigma;
  let b = d * r - job.giant.xyz;
  let bb = dot(b, b);
  let clouds = job.peak * exp(-0.5 * min(dot(o, o), 80.0)) + job.giant_peak * max(exp(-4.5 * bb / (job.wide * job.wide)) - 0.011109, 0.0) / 0.988891;
  // Large eddies are read where the gas came from, small ones where it is now. The noise takes offsets from the camera's origin.
  let now = at - vt_origin(job.sys);
  let mid = pl.z - g.d;
  let pair = vt_dust_drawn(vt_sys_row, dust_point(now + gk.by, mid), width / job.pc, dust_point(now, mid), gk.inner, gk.stretch);
  let phi = pair.x;
  return (gk.dense * (dot(disc, vt_phase_phi(pair, g.calm)) + g.clumped * vt_sech2(g.d, h.x) * phi) / job.pc + phi * clouds) / job.tau_h;
}
fn hb_clouds() {
  gk_n = 0u;
  for (var i = 0u; i < 8u; i++) {
    let l = job.gk[2u * i + 1u].x;
    if (l <= 0.0) { break; }
    gk_at[i] = GkCloud(job.gk[2u * i].xyz, job.gk[2u * i].w, l, i, 0.0, 1.0);
    gk_n = i + 1u;
  }
}
fn hb_edge(s: u32, steps: u32) -> f32 { return HB_RMIN * exp(f32(s) / f32(steps) * log(job.r_max / HB_RMIN)); }
fn hb_outflow(x: f32) -> f32 {
  let l = 1.0 + max(x, 0.0);
  let b = 1.0 + 4.0 * log(l);
  var m = b + 1.4 * sqrt(max(b - 1.0, 0.0));
  for (var i = 0; i < 4; i++) { m = b + log(m); }
  return 1.0 / (sqrt(m) * l * l);
}
fn hb_ionised(n: f32) -> f32 {
  let tau = 2.1 * job.d2g * pow(job.q49 * n / 1e3, 1.0 / 3.0);
  let a = 1.0 / (1.0 + 0.75 * pow(10.0, 0.65) * pow(3.0, -0.44));
  let b = 0.5 / (1.0 + 0.1 * pow(10.0 / 3.0, 1.5));
  return 1.0 / (1.0 + (2.0 / 3.0 + a * b) * tau) + a * b * tau / (1.0 + b * tau);
}

// Width (pc) of the gas at r that decides how much light reaches the front, never under a map patch: a wide cone near the
// stars that closes at the mean front (front.ts, lightCone).
fn hb_width(patch_pc: f32, r: f32, mean_r: f32) -> f32 {
  if (job.plain > 0.5) { return patch_pc; }
  return max(patch_pc, max(mean_r - r, 0.0) * min(1.0, 0.3333333 + 2.0 * job.spread / max(mean_r, 1e-6)));
}
@compute @workgroup_size(8, 8)
fn hb_sample(@builtin(global_invocation_id) id: vec3u) {
  vt_load(job.sys);
  hb_clouds();
  let t = id.x + HB_N * id.y;
  let d = normalize(hb_oct((vec2f(id.xy) + 0.5) / f32(HB_N)));
  let width = sqrt(12.566371 * hb_share(id.xy, HB_N));
  for (var s = 0u; s < HB_S; s++) {
    let r = sqrt(hb_edge(s, HB_S) * hb_edge(s + 1u, HB_S));
    work[t * HB_S + s] = hb_gas(d, r, hb_width(width * r, r, select(0.0, state[0].x, job.level > 0u)));
  }
}

// One radial step of a direction. c: ionised density at 1 pc.
struct HbRay { time: f32, used: f32, thin: f32, m1: f32, col: f32, r: f32, hit: u32, mass: f32, push: f32, blast: u32 }
fn hb_advance(q: ptr<function, HbRay>, g: f32, e0: f32, e1: f32, c: f32, mean_r: f32, n_mean: f32, qh: f32) {
  let rs = sqrt(e0 * e1);
  let dr = e1 - e0;
  let n2 = c * pow(rs, -1.5);
  let e = min(max(min(g, n_mean), n_mean * hb_outflow(rs / mean_r)), n2);
  let cube = (e1 * e1 * e1 - e0 * e0 * e0) / 3.0;
  let du = 12.566371 * HB_A * e * e * cube / qh;
  let flash = select(clamp((1.0 - (*q).thin) / max(du, 1e-20), 0.0, 1.0), 0.0, g > n2);
  let dt = (flash / HB_FLASH + (1.0 - flash) * max(1.0, sqrt(g / (n2 + select(HB_PUSH, 0.0, job.plain > 0.5) * job.q49 / (rs * rs)))) / HB_CII) * dr;
  let x = min(1.0, (job.age - (*q).time) / dt);
  if (g <= n2) { (*q).thin += du * x; }
  (*q).used += du * x;
  (*q).m1 += du * x * rs;
  (*q).time += dt;
  (*q).col += g * cube * x;
  if (x < 1.0) { (*q).r = e0 + x * dr; (*q).hit = select(2u, 1u, g > n2); }
}
fn hb_light(t: f32) -> f32 {
  let x = sqrt(clamp(t / job.age, 0.0, 1.0)) * 15.0;
  let i = min(u32(x), 14u);
  return max(mix(job.light[i / 4u][i % 4u], job.light[(i + 1u) / 4u][(i + 1u) % 4u], x - f32(i)), 1e-4);
}
// The same step with the light and pressures of its own time and a shell that keeps its momentum (front.ts, FrontPast).
fn hb_past(q: ptr<function, HbRay>, g: f32, e0: f32, e1: f32, c: f32, mean_r: f32, n_mean: f32, qh: f32) {
  let rs = sqrt(e0 * e1);
  let dr = e1 - e0;
  let n2 = c * pow(rs, -1.5);
  let leaving = hb_outflow(rs / mean_r);
  let cube = (e1 * e1 * e1 - e0 * e0 * e0) / 3.0;
  let unit = 12.566371 * HB_A * cube / qh;
  let e = min(max(min(g, n_mean), n_mean * leaving), n2);
  let du = unit * e * e;
  let h = hb_light((*q).time);
  let bright = sqrt(h);
  let was2 = n2 * bright;
  let m2 = n_mean * bright;
  let ee = min(max(min(g, m2), m2 * leaving), was2);
  let du1 = unit * ee * ee / h;
  let flash = select(clamp((1.0 - (*q).thin) / max(du1, 1e-20), 0.0, 1.0), 0.0, g > was2);
  let drive = was2 + HB_PUSH * job.q49 * h / (rs * rs);
  let net = drive - max(job.past.z, job.past.y * rs * g);
  let after = (*q).mass * (1.0 - flash) + max(g - was2, 0.0) * rs * rs * dr;
  let had = (*q).push * (1.0 - flash);
  var push = sqrt(max(had * had + 2.0 * after * rs * rs * net * dr, 0.0));
  if (push > after) { push = max(after, min(had, push)); }
  let slots = min(u32(job.past.w), 8u);
  while ((*q).blast < slots) {
    let pair = job.blast[(*q).blast / 2u];
    let b = select(pair.xy, pair.zw, ((*q).blast & 1u) == 1u);
    if (b.x > (*q).time) { break; }
    push += b.y * HB_BLAST;
    (*q).blast += 1u;
  }
  let v = select(1.0, clamp(push / max(after, 1e-20), 0.01, 5.0), after > 0.0);
  (*q).push = push;
  (*q).mass = after;
  let dt = (flash / HB_FLASH + (1.0 - flash) / (v * HB_CII)) * dr;
  let x = min(1.0, (job.age - (*q).time) / dt);
  if (g <= was2) { (*q).thin += du1 * x; }
  (*q).used += du * x;
  (*q).m1 += du * x * rs;
  (*q).time += dt;
  (*q).col += g * cube * x;
  if (x < 1.0) { (*q).r = e0 + x * dr; (*q).hit = select(2u, 1u, g > n2); }
}
fn hb_step(q: ptr<function, HbRay>, g: f32, e0: f32, e1: f32, c: f32, mean_r: f32, n_mean: f32, qh: f32) {
  if (job.past.x > 0.0) { hb_past(q, g, e0, e1, c, mean_r, n_mean, qh); } else { hb_advance(q, g, e0, e1, c, mean_r, n_mean, qh); }
}

var<workgroup> acc: array<vec4f, 256>;
var<workgroup> shared_r: vec4f;   // mean front, f, -, absorbed
fn hb_reduce(li: u32) {
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { acc[li] += acc[li + s]; }
    workgroupBarrier();
  }
}
@compute @workgroup_size(256)
fn hb_mean(@builtin(local_invocation_index) li: u32) {
  if (li == 0u) { shared_r = vec4f(0.0, 0.6, 1.0, 0.0); }
  workgroupBarrier();
  var vented = 0.0;
  for (var pass_i = 0u; pass_i < 5u; pass_i++) {
    let was = shared_r;
    let qh = was.y * job.q49;
    let c = sqrt(3.0 * qh / (12.566371 * HB_A));
    let mean_r = select(job.r_max, was.x, was.x > 0.0);
    let n_mean = select(1e30, c * pow(mean_r, -1.5), was.x > 0.0);
    var wall = vec2f(0.0);
    var any_r = 0.0;
    var used = 0.0;
    vented = 0.0;
    for (var k = 0u; k < 4u; k++) {
      let t = li * 4u + k;
      let share = hb_share(vec2u(t % HB_N, t / HB_N), HB_N);
      var q = HbRay(0.0, 0.0, 0.0, 0.0, 0.0, job.r_max, 0u, 0.0, 0.0, 0u);
      for (var s = 0u; s < HB_S && q.hit == 0u; s++) {
        hb_step(&q, work[t * HB_S + s], hb_edge(s, HB_S), hb_edge(s + 1u, HB_S), c, mean_r, n_mean, qh);
      }
      if (q.hit == 1u) { wall += share * vec2f(log(q.r), 1.0); }
      any_r += share * log(q.r);
      if (q.hit == 0u) { vented += share * (job.age - q.time); }
      used += share * select(min(q.used, 1.0), 1.0, q.hit == 1u || q.thin >= 1.0);
    }
    acc[li] = vec4f(wall, any_r, used);
    hb_reduce(li);
    if (li == 0u) {
      let a = acc[0];
      let r = exp(select(a.z, a.x / max(a.y, 1e-9), a.y > 1e-3));
      let n2 = c * pow(r, -1.5);
      shared_r = vec4f(r, select(was.y, hb_ionised(n2), pass_i < 4u), 1.0, a.w);
    }
    workgroupBarrier();
  }
  // Density met inside the mean front.
  var met = vec2f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let t = li * 4u + k;
    let share = hb_share(vec2u(t % HB_N, t / HB_N), HB_N);
    for (var s = 0u; s < HB_S && hb_edge(s, HB_S) < shared_r.x; s++) {
      met += share * vec2f(work[t * HB_S + s], 1.0) * (pow(hb_edge(s + 1u, HB_S), 3.0) - pow(hb_edge(s, HB_S), 3.0));
    }
  }
  acc[li] = vec4f(met, vented, 0.0);
  hb_reduce(li);
  if (li == 0u) {
    let qh = shared_r.y * job.q49;
    let n2 = sqrt(3.0 * qh / (12.566371 * HB_A)) * pow(shared_r.x, -1.5);
    state[0] = vec4f(shared_r.x, qh, shared_r.w, 0.85 * job.r_max);
    state[1] = vec4f(shared_r.y, n2, max(acc[0].x / max(acc[0].y, 1e-20), 1e-3), exp(-3.0 * HB_HOT / shared_r.x * acc[0].z));
  }
}

// Edges of the full map's steps: beyond the inner part each is as long as the patch it reads is wide (two texels), so
// no clump falls between two steps or counts for more than its size.
fn hb_patch(n: u32) -> f32 { return 2.0 * 3.5449077 / f32(n); }
// Never more than HB_OUTER: a job whose numbers are broken must still end.
const HB_OUTER: f32 = 512.0;
fn hb_steps(near: f32) -> u32 { return u32(clamp(ceil(log(job.r_max / near) / hb_patch(job.n)), 1.0, HB_OUTER)); }
fn hb_ring(s: u32, near: f32, outer: u32) -> f32 {
  if (s < HB_INNER) { return HB_RMIN * exp(f32(s) / f32(HB_INNER) * log(near / HB_RMIN)); }
  return near * exp(f32(s - HB_INNER) / f32(outer) * log(job.r_max / near));
}
// Front, how much of a wall stopped it, mean radius of use, share used, column; then the same after hb_fill.
fn hb_front(i: vec2u) -> u32 { return HB_WORK0 + 10u * (i.x + job.n * i.y); }
@compute @workgroup_size(8, 8)
fn hb_march(@builtin(global_invocation_id) id: vec3u) {
  vt_load(job.sys);
  let d = normalize(hb_oct((vec2f(id.xy) + 0.5) / f32(job.n)));
  let width = 2.0 * sqrt(12.566371 * hb_share(id.xy, job.n));
  let mean_r = state[0].x;
  let near = clamp(0.1 * mean_r, 2.0 * HB_RMIN, 0.5 * job.r_max);
  let outer = hb_steps(near);
  let qh = state[0].y;
  let c = state[1].y * pow(mean_r, 1.5);
  var q = HbRay(0.0, 0.0, 0.0, 0.0, 0.0, job.r_max, 0u, 0.0, 0.0, 0u);
  for (var s = 0u; s < HB_INNER + outer && q.hit == 0u; s++) {
    let e0 = hb_ring(s, near, outer);
    let e1 = hb_ring(s + 1u, near, outer);
    let r = sqrt(e0 * e1);
    hb_step(&q, hb_gas(d, r, hb_width(width * r, r, mean_r)), e0, e1, c, mean_r, state[1].y, qh);
  }
  var m = select(0.75, q.m1 / max(q.used, 1e-20) / q.r, q.used > 0.0);
  if (q.hit == 0u) {
    q.r = m * q.r / job.open_x;
    m = job.open_x;
  }
  let o = hb_front(id.xy);
  let cap = min(HB_REACH * mean_r, 0.85 * job.r_max);
  work[o] = q.r / pow(1.0 + pow(q.r / cap, 4.0), 0.25);
  // A front near the end of the map has no wall there: its light fades out toward it as on an open side, or all such
  // directions would end in one round edge.
  let far = smoothstep(0.4, 1.0, q.r / cap);
  m = mix(m, job.open_x, far);
  work[o + 1u] = select(0.0, 1.0 - far, q.hit == 1u);
  work[o + 2u] = m;
  work[o + 3u] = select(min(q.used, 1.0), 1.0, q.hit == 1u || q.thin >= 1.0);
  work[o + 4u] = q.col * pow(work[o] / q.r, 3.0);
}

// Light scattered and re-emitted inside the region fills narrow shadows:
// neighbouring directions share their fronts (front.ts).
@compute @workgroup_size(8, 8)
fn hb_fill(@builtin(global_invocation_id) id: vec3u) {
  var sum = array<f32, 5>(0.0, 0.0, 0.0, 0.0, 0.0);
  var ws = 0.0;
  let fill = max(HB_FILL_TEXELS, select(HB_FILL, 0.0, job.plain > 0.5) * f32(job.n) / 3.5449077);
  let wide = i32(min(ceil(2.0 * fill), 8.0));
  let across = 2 * wide + 1;
  for (var k = 0; k < across * across; k++) {
    let q = vec2i(k % across, k / across) - wide;
    let o = hb_front(hb_wrap(vec2i(id.xy) + q, i32(job.n)));
    let w = exp(-0.5 * f32(q.x * q.x + q.y * q.y) / (fill * fill));
    sum[0] += w * log(work[o]);
    sum[1] += w * work[o + 1u];
    sum[2] += w * work[o + 2u];
    sum[3] += w * work[o + 3u];
    sum[4] += w * work[o + 4u];
    ws += w;
  }
  let o = hb_front(id.xy);
  for (var c = 0u; c < 5u; c++) { work[o + 5u + c] = sum[c] / ws; }
}

fn hb_solve(m: f32) -> f32 {
  var lo = -30.0;
  var hi = 30.0;
  for (var i = 0; i < 18; i++) {
    let k = 0.5 * (lo + hi);
    var v = 1.0 / 3.0 - k / 12.0;
    var first = 0.25 - 0.05 * k;
    if (abs(k) > 0.4) {
      v = 1.0 / k - 2.0 / (k * k) + 2.0 / (k * k * k) - exp(-k) * 2.0 / (k * k * k);
      first = (1.0 - 3.0 * v) / k;
    }
    if (first / v < m) { lo = k; } else { hi = k; }
  }
  return 0.5 * (lo + hi);
}
// Offset of map level l in the packed data, floats.
fn hb_levels(l: u32) -> u32 {
  var o = HB_WORK0 + 10u * job.n * job.n;
  for (var i = 0u; i < l; i++) { o += 8u * (job.n >> i) * (job.n >> i); }
  return o;
}
fn hb_ln(p: vec2i) -> f32 { return work[hb_front(hb_wrap(p, i32(job.n))) + 5u]; }
@compute @workgroup_size(8, 8)
fn hb_shape(@builtin(global_invocation_id) id: vec3u) {
  let o = hb_front(id.xy);
  let p = vec2i(id.xy);
  let r = exp(work[o + 5u]);
  let shut = work[o + 6u];
  let col = work[o + 9u];
  let h2 = 12.566371 * hb_share(id.xy, job.n);
  let lap = (hb_ln(p - vec2i(1, 0)) + hb_ln(p + vec2i(1, 0)) + hb_ln(p - vec2i(0, 1)) + hb_ln(p + vec2i(0, 1)) - 4.0 * log(r)) / h2;
  let convex = clamp(0.5 * lap - 1.0, 0.0, 0.5 / sqrt(h2));
  let k = mix(hb_solve(work[o + 7u]), 1.0 + convex / 0.12, shut);
  let mean_r = state[0].x;
  let here = state[1].y * pow(r / mean_r, -1.5);
  let energy = 28.0 * pow(job.q49 / state[1].z, 0.2) * pow(job.age, 0.6);
  let push = 4.154 * sqrt(job.q49 / here);
  let leak = job.age / 0.5;
  let wind = select(push + (energy - push) * select(exp(-leak * leak), state[1].w, job.past.x > 0.0), energy, energy <= push);
  let w = min(0.8, wind / r);
  let inside = min(col, here * r * r * r / 3.0 * (1.0 - w * w * w));
  let swept = (col - inside) / (r * r);
  let wall = min(0.3 * r, max(swept / (here * 20.8), 1e-3 * r));
  let l = hb_levels(0u) + 8u * (id.x + job.n * id.y);
  work[l] = log(r / mean_r);
  work[l + 1u] = 0.0;
  work[l + 2u] = k;
  work[l + 3u] = w;
  work[l + 4u] = work[o + 8u];
  work[l + 5u] = log(swept + 1e-3);
  work[l + 6u] = wall / r;
  work[l + 7u] = shut;
}

@compute @workgroup_size(8, 8)
fn hb_mip(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n || id.y >= n) { return; }
  let src = hb_levels(job.level - 1u);
  var sum: array<f32, 8>;
  var ws = 0.0;
  var sq = 0.0;
  for (var j = 0u; j < 4u; j++) {
    let i = 2u * id.xy + vec2u(j & 1u, j >> 1u);
    let w = hb_solid(i, 2u * n);
    let o = src + 8u * (i.x + 2u * n * i.y);
    for (var c = 0u; c < 8u; c++) { sum[c] += w * work[o + c]; }
    sq += w * work[o] * work[o];
    ws += w;
  }
  let d = hb_levels(job.level) + 8u * (id.x + n * id.y);
  for (var c = 0u; c < 8u; c++) { work[d + c] = sum[c] / ws; }
  work[d + 1u] = max(0.0, (sum[1] + sq) / ws - (sum[0] / ws) * (sum[0] / ws));
}

// Every level with its border into the atlas cell's staging buffer.
@compute @workgroup_size(8, 8)
fn hb_store(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n + 2u || id.y >= n + 2u) { return; }
  var at = id.xy;
  if (job.level > 0u) {
    at.x += job.n + 2u;
    for (var i = 1u; i < job.level; i++) { at.y += (job.n >> i) + 2u; }
  }
  let s = hb_wrap(vec2i(id.xy) - 1, i32(n));
  let o = hb_levels(job.level) + 8u * (s.x + n * s.y);
  let k = at.x + job.row_words * at.y;
  cells[k] = vec2u(pack2x16float(vec2f(work[o], work[o + 1u])), pack2x16float(vec2f(work[o + 2u], work[o + 3u])));
  cells[k + job.row_words * (job.n + 8u)] = vec2u(pack2x16float(vec2f(work[o + 4u], work[o + 5u])), pack2x16float(vec2f(work[o + 6u], work[o + 7u])));
}
