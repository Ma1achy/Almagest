// The grid of a planetary nebula (pn.cpp fill()): n x n directions, octahedral, by m radii that go as k^1.3. Made in strips of `rows` rows of directions.
//   gas     density of a strip                              strip (floats, k slowest, then j, i)
//   stamp   globules' shades, outer knots and jets on it
//   use     what a direction's gas could take of the star's light, for the sum over the sphere; density packed for its texture
//   spend   the star's light left in each cell, packed      (reads the density texture)
//   blur    that light's mean over neighbours along u       (reads the texture of the light)
//   last    the light of each cell and its dust: [O III], hydrogen, [N II] in m slices, He II, [S II], dust in m more, and one of the star's light left at the
//           grid's end (all, above 54.4, above 24.6 eV); three numbers a word (rgb9e5); with the border that lets a sampler cross the folds
struct PnbJob { n: u32, m: u32, first: u32, rows: u32, stride: u32, knots: u32, need: f32, border: u32 }
@group(0) @binding(0) var<uniform> job: PnbJob;
@group(0) @binding(1) var<storage, read_write> strip: array<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<u32>;
@group(0) @binding(3) var<storage, read_write> taken: array<f32>;
@group(0) @binding(4) var<storage, read> knots: array<vec4f>;
@group(0) @binding(5) var t_rho: texture_3d<f32>;
@group(0) @binding(6) var t_left: texture_3d<f32>;
fn pnb_rad(k: f32) -> f32 { return st_own(9u).y * pow(k / f32(job.m), PNS_POW); }
fn pnb_dir(i: u32, j: u32) -> vec3f { return pns_oct((f32(i) + 0.5) / f32(job.n), (f32(j) + 0.5) / f32(job.n)); }
fn pnb_wrap(i0: i32, j0: i32) -> vec2i {
  let n = i32(job.n);
  var i = i0;
  var j = j0;
  if (i < 0) { i = -1 - i; j = n - 1 - j; } else if (i >= n) { i = 2 * n - 1 - i; j = n - 1 - j; }
  if (j < 0) { j = -1 - j; i = n - 1 - i; } else if (j >= n) { j = 2 * n - 1 - j; i = n - 1 - i; }
  return vec2i(i, j);
}
fn pnb_at(i: u32, j: u32, k: u32) -> u32 { return (k * job.rows + j) * job.n + i; }
@compute @workgroup_size(8, 8, 1) fn gas(@builtin(global_invocation_id) id: vec3u) {
  let k = id.z + job.border;   // here: the first radius of this dispatch
  if (id.x >= job.n || id.y >= job.rows || k >= job.m) { return; }
  strip[pnb_at(id.x, id.y, k)] = pns_gas(pnb_dir(id.x, job.first + id.y), pnb_rad(f32(k) + 0.5));
}
// Knots: direction, distance; size, peak, tail, 1 for a round one (outer knots) or 0 (a globule, which trails gas).
@compute @workgroup_size(8, 8) fn stamp(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n || id.y >= job.rows) { return; }
  let d = pnb_dir(id.x, job.first + id.y);
  for (var q = 0u; q < job.knots; q++) {
    let a = knots[2u * q];
    let b = knots[2u * q + 1u];
    let th = length(d - a.xyz) * a.w / b.x;
    if (th > 3.2) { continue; }
    let round = b.w > 0.5;
    for (var k = 0u; k < job.m; k++) {
      let r = pnb_rad(f32(k) + 0.5);
      let z = (r - a.w) / b.x;
      if (z < -3.2) { continue; }
      if (z > 3.2 && (round || r > a.w + b.z)) { break; }
      var g = b.y * exp(-0.5 * (th * th + z * z));
      if (round) { g *= exp(2.2 * pns_fbm(d * (a.w * 0.8 / b.x) + vec3f(0.0, 0.0, (r - a.w) * 0.8 / b.x), st_seed() ^ 71u, 3u, 0.5)); }
      if (!round && z > 0.0) {
        let t = (r - a.w) / b.z;
        let e = (th - 1.1 - 0.5 * t) / 0.45;
        g += 0.16 * b.y * exp(-0.5 * e * e) * pow(max(0.0, 1.0 - t), 1.5) * (1.0 - exp(-z));
      }
      strip[pnb_at(id.x, id.y, k)] += g;
    }
  }
  let jet = st_own(10u);
  let light = st_own(11u);
  if (light.x > 0.0 && abs(dot(d, jet.xyz)) >= 0.7) {
    let sg = select(-1.0, 1.0, dot(d, jet.xyz) > 0.0);
    let end = select(light.y, light.z, sg > 0.0);
    let axis = pns_unit(cross(jet.xyz, vec3f(0.6, 0.0, 0.8)));
    for (var k = 0u; k < job.m; k++) {
      let r = pnb_rad(f32(k) + 0.5);
      if (r < 0.3 || r > end) { continue; }
      let a = pns_turn(jet.xyz, axis, jet.w * (r - 1.0)) * sg;
      let q = length(d - a) * r / 0.022;
      if (q < 4.0) { strip[pnb_at(id.x, id.y, k)] += light.x * 0.6 * exp(-0.5 * q * q) * (1.0 + 0.8 * pns_noise(vec3f(r * 14.0, sg * 3.0, 0.0), st_seed() ^ 72u)); }
    }
  }
}
@compute @workgroup_size(8, 8) fn use_up(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n || id.y >= job.rows) { return; }
  let f = 2.0 * (vec2f(vec2u(id.x, job.first + id.y)) + 0.5) / f32(job.n) - 1.0;
  let z = 1.0 - abs(f.x) - abs(f.y);
  let g = select(f, 1.0 - abs(f.yx), z < 0.0);
  let w = pow(dot(g, g) + z * z, -1.5);
  var t = 0.0;
  for (var k = 0u; k < job.m; k++) {
    let r = pnb_rad(f32(k) + 0.5);
    let p = min(strip[pnb_at(id.x, id.y, k)], 4.0);
    t += p * p * r * r * (pnb_rad(f32(k) + 1.0) - pnb_rad(f32(k)));
  }
  taken[2u * id.x + 2u * job.n * (job.first + id.y)] = w * t;
  taken[2u * id.x + 2u * job.n * (job.first + id.y) + 1u] = w;
}
// Two neighbours a word, for a texture of half floats.
@compute @workgroup_size(8, 8, 1) fn pack(@builtin(global_invocation_id) id: vec3u) {
  if (2u * id.x >= job.n || id.y >= job.rows || id.z >= job.m) { return; }
  cells[(id.z * job.rows + id.y) * (job.n / 2u) + id.x] = pack2x16float(vec2f(strip[pnb_at(2u * id.x, id.y, id.z)], strip[pnb_at(2u * id.x + 1u, id.y, id.z)]));
}
@compute @workgroup_size(8, 8) fn spend(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n || id.y >= job.rows) { return; }
  let Q = job.need * st_own(8u).x;
  var s = Q;
  for (var k = 0u; k < job.m; k++) {
    let r = pnb_rad(f32(k) + 0.5);
    let p = textureLoad(t_rho, vec3u(id.x, job.first + id.y, k), 0).x;
    let s1 = s * exp(-p * p * r * r * (pnb_rad(f32(k) + 1.0) - pnb_rad(f32(k))) / max(s, 1e-9 * Q));
    strip[pnb_at(id.x, id.y, k)] = 0.5 * (s + s1) / Q;
    s = s1;
  }
}
fn pnb_wide() -> vec2i { let b = max(1, i32(job.n) / 48); return vec2i(b, max(1, b / 4)); }
@compute @workgroup_size(8, 8, 1) fn blur(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n || id.y >= job.rows || id.z >= job.m) { return; }
  let b = pnb_wide();
  var t = 0.0;
  for (var d = -b.x; d <= b.x; d += b.y) { t += textureLoad(t_left, vec3i(pnb_wrap(i32(id.x) + d, i32(job.first + id.y)), i32(id.z)), 0).x; }
  strip[pnb_at(id.x, id.y, id.z)] = t / f32(2 * (b.x / b.y) + 1);
}
// Three numbers with one exponent, as the texture format rgb9e5ufloat has them.
fn pnb_e5(v: vec3f) -> u32 {
  let c = clamp(v, vec3f(0.0), vec3f(65408.0));
  let top = max(c.x, max(c.y, c.z));
  if (top <= 0.0) { return 0u; }
  var e = max(-16, i32(floor(log2(top)))) + 16;
  if (floor(top / exp2(f32(e) - 24.0) + 0.5) >= 512.0) { e += 1; }
  let m = vec3u(min(floor(c / exp2(f32(e) - 24.0) + 0.5), vec3f(511.0)));
  return m.x | (m.y << 9u) | (m.z << 18u) | (u32(e) << 27u);
}
@compute @workgroup_size(8, 8) fn last(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n + 2u || id.y >= job.rows) { return; }
  let at = pnb_wrap(i32(id.x) - 1, i32(job.first + id.y) - 1);
  let b = pnb_wide();
  let own = st_own(9u);
  let Q = job.need * st_own(8u).x;
  let QH = Q * own.z;
  let Q1 = Q * own.w;
  var s = Q;
  var h = QH;
  var g = Q1;
  for (var k = 0u; k < job.m; k++) {
    let r = pnb_rad(f32(k) + 0.5);
    let p = textureLoad(t_rho, vec3i(at, i32(k)), 0).x;
    let use_ = p * p * r * r * (pnb_rad(f32(k) + 1.0) - pnb_rad(f32(k)));
    let s1 = s * exp(-use_ / max(s, 1e-9 * Q));
    let h1 = h * exp(-0.55 * use_ / max(h, 1e-9 * Q));
    let g1 = g * exp(-0.12 * use_ / max(g, 1e-9 * Q));
    var B = 0.0;
    for (var d = -b.x; d <= b.x; d += b.y) { B += textureLoad(t_left, vec3i(pnb_wrap(at.x, at.y + d), i32(k)), 0).x; }
    let left = 0.88 * 0.5 * (s + s1) / Q + 0.12 * B / f32(2 * (b.x / b.y) + 1);
    let L = pns_shine(p, r, left, 0.5 * (h + h1) / max(QH, 1e-30), 0.5 * (g + g1) / Q1);
    cells[(k * job.rows + id.y) * job.stride + id.x] = pnb_e5(vec3f(L.o3, L.hb, L.n2));
    cells[((job.m + k) * job.rows + id.y) * job.stride + id.x] = pnb_e5(vec3f(L.he, L.s2, L.dust));
    s = s1;
    h = h1;
    g = g1;
  }
  cells[(2u * job.m * job.rows + id.y) * job.stride + id.x] = pnb_e5(vec3f(s / Q, h / max(QH, 1e-30), g / Q1));
}
