// source: tools/studies/planetary/pn.cpp fill(), with engine/render/nebulae/planetary/gas.wgsl
//   fb_gas     density of each cell, with the globules' shades, outer knots and jets on it
//   fb_need    what the gas could take of the star's light, summed over the sphere
//   fb_spend   the star's light left in each cell
//   fb_light   [O III], hydrogen, and [N II] with [S II] of each cell, and what each direction gives off
//   fb_veil    He II and dust, a cell for eight
//   fb_whole   the light of the whole nebula, line by line
struct FbJob { n: u32, m: u32, first: u32, rows: u32, knots: u32, knots_at: u32, holds_at: u32, seed: u32 }
@group(0) @binding(0) var<uniform> job: FbJob;
@group(0) @binding(1) var<storage, read_write> work: array<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<u32>;
@group(0) @binding(3) var<storage, read_write> state: array<f32, 8>;
@group(0) @binding(4) var<storage, read> own: array<vec4f>;
fn st_own(i: u32) -> vec4f { return own[i]; }
fn st_seed() -> u32 { return job.seed; }

const FB_SUMS: u32 = 6u;
fn fb_rad(k: f32) -> f32 { return st_own(9u).y * pow(k / f32(job.m), PNS_POW); }
fn fb_wide(k: u32) -> f32 { return fb_rad(f32(k) + 1.0) - fb_rad(f32(k)); }
fn fb_dir(i: u32, j: u32) -> vec3f { return pns_oct((f32(i) + 0.5) / f32(job.n), (f32(j) + 0.5) / f32(job.n)); }
fn fb_wrap(p: vec2i) -> vec2u {
  let n = i32(job.n);
  var q = p;
  if (q.x < 0) { q = vec2i(-1 - q.x, n - 1 - q.y); } else if (q.x >= n) { q = vec2i(2 * n - 1 - q.x, n - 1 - q.y); }
  if (q.y < 0) { q = vec2i(n - 1 - q.x, -1 - q.y); } else if (q.y >= n) { q = vec2i(n - 1 - q.x, 2 * n - 1 - q.y); }
  return vec2u(q);
}
fn fb_at(p: vec2u, k: u32) -> u32 { return (k * job.n + p.y) * job.n + p.x; }
fn fb_left() -> u32 { return job.n * job.n * job.m; }
fn fb_sums(p: vec2u) -> u32 { return 2u * fb_left() + FB_SUMS * (p.y * job.n + p.x); }
fn fb_share(p: vec2u) -> f32 {
  let f = 2.0 * (vec2f(p) + 0.5) / f32(job.n) - 1.0;
  let z = 1.0 - abs(f.x) - abs(f.y);
  let g = select(f, 1.0 - abs(f.yx), z < 0.0);
  return pow(dot(g, g) + z * z, -1.5) / (3.14159265 * f32(job.n * job.n));
}
fn fb_use(rho: f32, k: u32) -> f32 {
  let r = fb_rad(f32(k) + 0.5);
  return rho * rho * r * r * fb_wide(k);
}

fn fb_knot(d: vec3f, r: f32, q: u32) -> f32 {
  let a = own[job.knots_at + 2u * q];
  let b = own[job.knots_at + 2u * q + 1u];
  let th = length(d - a.xyz) * a.w / b.x;
  let z = (r - a.w) / b.x;
  let round = b.w > 0.5;
  if (th > 3.2 || z < -3.2 || (z > 3.2 && (round || r > a.w + b.z))) { return 0.0; }
  var g = b.y * exp(-0.5 * (th * th + z * z));
  if (round) { return g * exp(2.2 * pns_fbm(d * (a.w * 0.8 / b.x) + vec3f(0.0, 0.0, (r - a.w) * 0.8 / b.x), st_seed() ^ 71u, 3u, 0.5)); }
  if (z > 0.0) {
    let t = (r - a.w) / b.z;
    let e = (th - 1.1 - 0.5 * t) / 0.45;
    g += 0.16 * b.y * exp(-0.5 * e * e) * pow(max(0.0, 1.0 - t), 1.5) * (1.0 - exp(-z));
  }
  return g;
}
fn fb_jet(d: vec3f, r: f32) -> f32 {
  let jet = st_own(10u);
  let light = st_own(11u);
  let along = dot(d, jet.xyz);
  let sg = select(-1.0, 1.0, along > 0.0);
  if (light.x <= 0.0 || abs(along) < 0.7 || r < 0.3 || r > select(light.y, light.z, sg > 0.0)) { return 0.0; }
  let a = pns_turn(jet.xyz, pns_unit(cross(jet.xyz, vec3f(0.6, 0.0, 0.8))), jet.w * (r - 1.0)) * sg;
  let q = length(d - a) * r / 0.022;
  if (q >= 4.0) { return 0.0; }
  return light.x * 0.6 * exp(-0.5 * q * q) * (1.0 + 0.8 * pns_noise(vec3f(r * 14.0, sg * 3.0, 0.0), st_seed() ^ 72u));
}
@compute @workgroup_size(8, 8) fn fb_gas(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2u(id.x, job.first + id.y);
  if (p.x >= job.n || id.y >= job.rows) { return; }
  let d = fb_dir(p.x, p.y);
  var use_ = 0.0;
  for (var k = 0u; k < job.m; k++) {
    let r = fb_rad(f32(k) + 0.5);
    var rho = pns_gas(d, r) + fb_jet(d, r);
    for (var q = 0u; q < job.knots; q++) { rho += fb_knot(d, r, q); }
    work[fb_at(p, k)] = rho;
    use_ += fb_use(min(rho, 4.0), k);
  }
  work[fb_sums(p)] = use_ * fb_share(p);
  work[fb_sums(p) + 1u] = fb_share(p);
}
fn fb_sum(c: u32) -> f32 {
  var all = 0.0;
  for (var j = 0u; j < job.n; j++) {
    var row = 0.0;
    for (var i = 0u; i < job.n; i++) { row += work[fb_sums(vec2u(i, j)) + c]; }
    all += row;
  }
  return all;
}
@compute @workgroup_size(1) fn fb_need() { state[0] = fb_sum(0u) / fb_sum(1u); }

struct FbBeam { s: f32, h: f32, g: f32 }
struct FbMean { left: f32, he: f32, he1: f32 }
fn fb_beam() -> FbBeam {
  let q = state[0] * st_own(8u).x;
  return FbBeam(q, q * st_own(9u).z, q * st_own(9u).w);
}
fn fb_pass(b: ptr<function, FbBeam>, rho: f32, k: u32, star: FbBeam) -> FbMean {
  let use_ = fb_use(rho, k);
  let was = *b;
  let least = 1e-9 * star.s;
  (*b).s = was.s * exp(-use_ / max(was.s, least));
  (*b).h = was.h * exp(-0.55 * use_ / max(was.h, least));
  (*b).g = was.g * exp(-0.12 * use_ / max(was.g, least));
  return FbMean(0.5 * (was.s + (*b).s) / star.s, 0.5 * (was.h + (*b).h) / max(star.h, 1e-30), 0.5 * (was.g + (*b).g) / star.g);
}
@compute @workgroup_size(8, 8) fn fb_spend(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2u(id.x, job.first + id.y);
  if (p.x >= job.n || id.y >= job.rows) { return; }
  let star = fb_beam();
  var beam = star;
  for (var k = 0u; k < job.m; k++) { work[fb_left() + fb_at(p, k)] = fb_pass(&beam, work[fb_at(p, k)], k, star).left; }
}
// source: pn.cpp fill(), light that neighbours scatter into a shade: a box of a 48th of the sphere's width each way, here five places across it
fn fb_near(p: vec2u, k: u32) -> f32 {
  let b = max(1, i32(job.n) / 96);
  var sum = 0.0;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) { sum += work[fb_left() + fb_at(fb_wrap(vec2i(p) + b * vec2i(i, j)), k)]; } }
  return sum / 25.0;
}
fn fb_e5(v: vec3f) -> u32 {
  let c = clamp(v, vec3f(0.0), vec3f(65408.0));
  let top = max(c.x, max(c.y, c.z));
  if (top <= 0.0) { return 0u; }
  var e = max(-16, i32(floor(log2(top)))) + 16;
  if (floor(top / exp2(f32(e) - 24.0) + 0.5) >= 512.0) { e += 1; }
  let m = vec3u(min(floor(c / exp2(f32(e) - 24.0) + 0.5), vec3f(511.0)));
  return m.x | (m.y << 9u) | (m.z << 18u) | (u32(e) << 27u);
}
fn fb_shine(p: vec2u, k: u32, at: FbMean) -> PnsLines {
  return pns_shine(work[fb_at(p, k)], fb_rad(f32(k) + 0.5), 0.88 * at.left + 0.12 * fb_near(p, k), at.he, at.he1);
}
@compute @workgroup_size(8, 8) fn fb_light(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, job.first + id.y);
  let wide = job.n + 2u;
  if (q.x >= wide || id.y >= job.rows) { return; }
  let p = fb_wrap(vec2i(q) - 1);
  let inside = all(q >= vec2u(1u)) && all(q <= vec2u(job.n));
  let star = fb_beam();
  var beam = star;
  var sum = vec4f(0.0);
  var spread = 0.0;
  for (var k = 0u; k < job.m; k++) {
    let L = fb_shine(p, k, fb_pass(&beam, work[fb_at(p, k)], k, star));
    cells[(k * wide + q.y) * wide + q.x] = fb_e5(vec3f(L.o3, L.hb, L.n2 + L.s2));
    let holds = own[job.holds_at + k / 4u][k % 4u];
    sum += holds * vec4f(L.o3, L.hb, L.n2 + L.s2, L.he);
    let x = pow((f32(k) + 0.5) / f32(job.m), PNS_POW);
    spread += holds * L.hb * x * x;
  }
  if (!inside) { return; }
  let to = fb_sums(p);
  let share = fb_share(p);
  for (var c = 0u; c < 4u; c++) { work[to + c] = share * sum[c]; }
  work[to + 4u] = share * spread;
  work[to + 5u] = share;
}
@compute @workgroup_size(8, 8) fn fb_veil(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, job.first + id.y);
  let wide = job.n / 2u + 2u;
  if (q.x >= wide || id.y >= job.rows) { return; }
  let star = fb_beam();
  var beams = array<FbBeam, 4>(star, star, star, star);
  var sum = vec2f(0.0);
  for (var k = 0u; k < job.m; k++) {
    for (var i = 0u; i < 4u; i++) {
      let p = fb_wrap(2 * (vec2i(q) - 1) + vec2i(i32(i & 1u), i32(i >> 1u)));
      var beam = beams[i];
      let L = fb_shine(p, k, fb_pass(&beam, work[fb_at(p, k)], k, star));
      beams[i] = beam;
      sum += 0.125 * vec2f(L.he, L.dust);
    }
    if ((k & 1u) == 0u) { continue; }
    cells[(job.n + 2u) * (job.n + 2u) * job.m + ((k / 2u) * wide + q.y) * wide + q.x] = fb_e5(vec3f(sum.x, sum.y * st_own(9u).y, 0.0));
    sum = vec2f(0.0);
  }
}
@compute @workgroup_size(1) fn fb_whole() {
  let all = fb_sum(5u);
  for (var c = 0u; c < 4u; c++) { state[1u + c] = fb_sum(c) / all; }
  state[5] = sqrt(fb_sum(4u) / all / max(state[2], 1e-30));
}
