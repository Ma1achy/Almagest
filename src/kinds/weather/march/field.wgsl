// Cloud at a point: `Sky::read`, `pages_at`, `rain` and `clear_` of kinds/weather/core/src/clouds.rs, line by line, in 32 bits. Lengths in km.
// Places are in the frame of the point of the sphere under the eye (x east, y north, z up), so that heights keep their metres. Not here yet: fog, known hills and
// clouds grown in voxels.
const K = 24u;
const PAGES = 2u;
const WORDS = 8u;                                         // of a texel, see texel_of
struct Sheet { c: vec4f, e: vec4f, n: vec4f, k: vec4f, at: vec4u }   // the page's axes in this frame, w: the frame's origin along each, km; k: texel, half its width in texels; at: its first word, first number of its clear table
struct Sky {
  r: f32, top: f32, gone: f32, sheets: u32,   // gone: hours since the billows lay as their block has them
  body: array<vec4f, 3>,      // the frame's x, y and z on the planet's axes
  sheet: array<Sheet, PAGES>,
  puff: array<vec4f, 8>,      // each size of billow: the origin's place in cells, whole blocks left out; one over its size
  ice: array<vec4f, 4>,       // the same for the bulges of thick ice
}
@group(0) @binding(0) var<uniform> sky: Sky;
@group(0) @binding(1) var<storage, read> sheet_words: array<u32>;
// The first page goes on in two more: 128 MB a buffer is what every device has. The second page stands in one of its own, so that each can be made anew beside the other. A texel's words lie in one buffer.
@group(0) @binding(11) var<storage, read> sheet_words_1: array<u32>;
@group(0) @binding(12) var<storage, read> sheet_words_2: array<u32>;
@group(0) @binding(13) var<storage, read> sheet_words_3: array<u32>;
const EACH = 33554432u;
@group(0) @binding(2) var<storage, read> spans: array<f32>;
@group(0) @binding(3) var<storage, read> billows: array<vec4f>;     // Block of noise.rs: 128 a side

fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn height_of(p: vec3f) -> f32 { let q = dot(p.xy, p.xy) + p.z * (p.z + 2.0 * sky.r); return q / (sqrt(max(q + sky.r * sky.r, 1.0)) + sky.r); }
fn up_at(p: vec3f) -> vec3f { return normalize(vec3f(p.xy, p.z + sky.r)); }
fn on_body(v: vec3f) -> vec3f { return sky.body[0].xyz * v.x + sky.body[1].xyz * v.y + sky.body[2].xyz * v.z; }
fn off_body(v: vec3f) -> vec3f { return vec3f(dot(sky.body[0].xyz, v), dot(sky.body[1].xyz, v), dot(sky.body[2].xyz, v)); }
fn cdf(x: f32) -> f32 { return 1.0 / (1.0 + exp(-1.5976 * x - 0.07056 * x * x * x)); }

// ---- noise.rs
fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u); }
fn g3(h: u32, v: vec3f) -> f32 { return dot(vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0, v); }
fn corner(i: vec3i, o: vec3i, v: vec3f, s: u32) -> f32 { let c = i + o; return g3(hash(c.x, c.y, c.z, s), v - vec3f(o)); }
fn noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p); let i = vec3i(f); let v = p - f; let w = v * v * v * (v * (v * 6.0 - 15.0) + 10.0);
  let a = mix(corner(i, vec3i(0, 0, 0), v, s), corner(i, vec3i(1, 0, 0), v, s), w.x); let b = mix(corner(i, vec3i(0, 1, 0), v, s), corner(i, vec3i(1, 1, 0), v, s), w.x);
  let c = mix(corner(i, vec3i(0, 0, 1), v, s), corner(i, vec3i(1, 0, 1), v, s), w.x); let d = mix(corner(i, vec3i(0, 1, 1), v, s), corner(i, vec3i(1, 1, 1), v, s), w.x);
  return 3.52 * mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}
fn billow_at(i: vec3i) -> vec4f { let q = vec3u(i & vec3i(127)); return billows[(q.z * 128u + q.y) * 128u + q.x]; }
// p in cells, eight texels each.
fn billow(p: vec3f) -> vec4f {
  let q = p * 8.0; let f = floor(q); let t = q - f; let i = vec3i(f);
  let a = mix(mix(billow_at(i), billow_at(i + vec3i(1, 0, 0)), t.x), mix(billow_at(i + vec3i(0, 1, 0)), billow_at(i + vec3i(1, 1, 0)), t.x), t.y);
  let b = mix(mix(billow_at(i + vec3i(0, 0, 1)), billow_at(i + vec3i(1, 0, 1)), t.x), mix(billow_at(i + vec3i(0, 1, 1)), billow_at(i + vec3i(1, 1, 1)), t.x), t.y);
  return mix(a, b, t.z);
}

// ---- pages
struct Read { c: array<f32, 24>, tx: f32 }
// Where a point lies on sheet s, in texels; x below 0: not on it.
fn on_sheet(s: u32, p: vec3f) -> vec2f {
  let rr = sky.r + height_of(p); let q = vec3f(dot(sky.sheet[s].e.xyz, p) + sky.sheet[s].e.w, dot(sky.sheet[s].n.xyz, p) + sky.sheet[s].n.w, dot(sky.sheet[s].c.xyz, p) + sky.sheet[s].c.w) / rr;
  if (q.z < -0.2) { return vec2f(-1.0); }
  let l = length(q.xy); let h = sky.sheet[s].k.y; let k = select(atan2(l, q.z) / max(l, 1e-12), 1.0, l < 1e-9) * sky.r / sky.sheet[s].k.x; let u = q.xy * k + h - 0.5;
  if (any(u < vec2f(1.0)) || any(u >= vec2f(2.0 * h - 2.0))) { return vec2f(-1.0); }
  return u;
}
fn eight(at: u32) -> array<u32, 8> {
  let o = at % EACH; var q: array<u32, 8>;
  switch at / EACH {
    case 0u: { for (var i = 0u; i < 8u; i++) { q[i] = sheet_words[o + i]; } }
    case 1u: { for (var i = 0u; i < 8u; i++) { q[i] = sheet_words_1[o + i]; } }
    case 2u: { for (var i = 0u; i < 8u; i++) { q[i] = sheet_words_2[o + i]; } }
    default: { for (var i = 0u; i < 8u; i++) { q[i] = sheet_words_3[o + i]; } }
  }
  return q;
}
// Words of a texel: halves of the low base and top, the deep base and top; bytes of the middle base and thickness, the ice's top and thickness; four extinctions as
// fourth roots; depth in a heap, heaped share, depth in a tower, rain; four slopes; halves of the wind's shear; plates, and which layers there are.
fn texel_of(s: u32, i: u32) -> array<f32, 24> {
  let q = eight(sky.sheet[s].at.x + i * WORDS); var c: array<f32, 24>;
  let a = unpack2x16float(q[0]); let b = unpack2x16float(q[1]); c[0] = a.x; c[1] = a.y; c[3] = b.x; c[4] = b.y;
  let h = unpack4x8unorm(q[2]); c[12] = h.x * 10.0 + 1.0; c[13] = c[12] + h.y * 2.55; c[7] = h.z * 17.4 + 3.0; c[6] = c[7] - h.w * 6.4;
  let e = unpack4x8unorm(q[3]) * 4.47; let last = q[7]; let on = last >> 16u;
  let k = select(vec4f(0.0), max(e * e * e * e, vec4f(1e-6)), (vec4u(on) & vec4u(1u, 2u, 4u, 8u)) != vec4u(0u)); c[2] = k.x; c[5] = k.y; c[14] = k.z; c[8] = k.w;
  let m = unpack4x8unorm(q[4]); c[15] = m.x; c[10] = m.y; c[22] = m.z; c[11] = m.w * 75.0; c[9] = 0.42 + 0.58 * sm(0.0, 0.1, c[22]);
  let l = unpack4x8unorm(q[5]) * 3.2 - 1.6; c[16] = l.x; c[17] = l.y; c[18] = l.z; c[19] = l.w;
  let w = unpack2x16float(q[6]); c[20] = w.x; c[21] = w.y; c[23] = unpack2x16float(last & 0xffffu).x;
  return c;
}
fn sheet_read(s: u32, u: vec2f) -> array<f32, 24> {
  let i = vec2u(u); let f = u - vec2f(i); let n = sky.sheet[s].at.z; let o = i.y * n + i.x;
  var a = texel_of(s, o); var b = texel_of(s, o + 1u); var c = texel_of(s, o + n); var d = texel_of(s, o + n + 1u); var r: array<f32, 24>;
  for (var k = 0u; k < K; k++) { r[k] = mix(mix(a[k], b[k], f.x), mix(c[k], d[k], f.x), f.y); }
  return r;
}
fn sky_read(p: vec3f) -> Read {
  var got: Read; got.tx = 1e9; var w = -1.0;
  for (var s = 0u; s < sky.sheets; s++) {
    let u = on_sheet(s, p); if (u.x < 0.0) { continue; }
    var c = sheet_read(s, u); let tx = sky.sheet[s].k.x;
    // the outer tenth of a page fades into the next one, so that no edge shows
    if (w >= 0.0) { for (var k = 0u; k < K; k++) { got.c[k] = mix(c[k], got.c[k], w); } got.tx = mix(tx, got.tx, w); return got; }
    let h = sky.sheet[s].k.y; let e = 1.0 - max(abs(u.x - h), abs(u.y - h)) / h; got.c = c; got.tx = tx; if (e > 0.12) { return got; } w = sm(0.0, 0.12, e);
  }
  return got;
}
// How far a ray that climbs or sinks by `am` a km may go from height z without meeting cloud, km; 0: not known to be clear.
fn clear_way(p: vec3f, z: f32, am: f32) -> f32 {
  for (var s = 0u; s < sky.sheets; s++) {
    let u = on_sheet(s, p); if (u.x < 0.0) { continue; } let h = sky.sheet[s].k.y; if (max(abs(u.x - h), abs(u.y - h)) / h > 0.85) { continue; }
    var best = 0.0; var base = sky.sheet[s].at.y;
    for (var lv = 0u; lv < 3u; lv++) {
      let bl = 8u << (2u * lv); let m = sky.sheet[s].at.z / bl + 1u; let q = base + (u32(u.y) / bl * m + u32(u.x) / bl) * 8u; var g = 1e6;
      for (var k = 0u; k < 4u; k++) { let b = spans[q + 2u * k] - select(0.45, 1.15, k == 2u); let t = spans[q + 2u * k + 1u] + 1.05; if (t < b) { continue; } if (z > t) { g = min(g, z - t); } else if (z < b) { g = min(g, b - z); } else { g = -1.0; } }
      if (g <= 0.0) { break; }
      best = max(best, min(sky.sheet[s].k.x * f32(bl), g / am)); base += m * m * 8u;
    }
    return best;
  }
  return 0.0;
}

// ---- what stands at a point
struct Cloud { drops: f32, ice: f32, c: array<f32, 24>, tx: f32 }
fn layer(zz: f32, b: f32, t: f32, rb: f32, rt: f32) -> f32 { if (zz <= b || zz >= t) { return 0.0; } return min((zz - b) / rb, 1.0) * min((t - zz) / rt, 1.0); }
// Mean extinction k times a profile becomes cloud of a natural density in a matching share of the space: the mean stays, the edge turns hard.
struct Lumps { near: bool, nw: f32, u: f32, wd: f32 }
fn fill_(l: Lumps, k: f32, profile: f32, heap0: f32, solid: f32) -> f32 {
  let m = k * profile; let heap = min(heap0, 1.0) * l.nw; if (!l.near || heap < 0.02 || m <= 0.0) { return m; }
  let ks = max(solid, 1.25 * k); let f = clamp((m / ks - 0.13) * 3.4 + 0.10, 0.0, 1.15);
  return mix(m, ks * sm(-l.wd, l.wd, f - l.u) * sm(0.0, 0.12, f), heap);
}
// The planet's east at a place, in this frame.
fn east_of(up: vec3f) -> vec3f { let b = on_body(up); let r = max(length(b.xy), 1e-9); return off_body(vec3f(-b.y / r, b.x / r, 0.0)); }
fn cloud_at(p: vec3f, foot: f32) -> Cloud {
  var o: Cloud; let z = height_of(p); let first = sky_read(p); o.c = first.c; o.tx = first.tx; if (first.tx > 1e8) { return o; }
  var c = first.c; var c0 = first.c;     // the column straight above: sheets are not moved by the billows of the heaps under them
  if (z > max(max(c[1], c[4]), max(c[7], c[13])) + 1.0) { return o; }
  let up = up_at(p); let body = on_body(p); let big = sm(2.5, 7.0, c[4] - c[3]) * sm(0.5, 6.0, c[5] * (c[4] - c[3])); let depth = select(c[4] - c[3], c[1] - c[0], z < c[1] + 0.3); var zz = z;
  var l = Lumps(foot < 2.7 && z < max(c[1], c[4]) + 0.9 && (c[2] > 0.0 || c[5] > 0.0), 1.0 - sm(0.30, 0.90, foot), 0.0, 1.0);
  if (l.near) { // solid billows, sizes halving from 3.4 km; a cloud carries only those that fit it. The place of reading moves, so walls bulge and overhang; then see `fill_`
    var am = 0.0; var tot = 1e-6; var lost = 0.0; var size = 3.4; var v = vec3f(0.0); var lump = 0.0; var b0 = 0.0;   // small lumps, for the ragged underside
    let rises = body - (on_body(up) - sky.body[2].xyz) * (3.6 * sky.gone);   // carried by the wind, and rising through the cloud at a metre a second, as real turrets do
    let hs = max(c[10] * select(1.0 - sm(0.04, 0.22, foot), 1.0, c[15] > 0.02), big) * (1.0 - sm(0.35, 1.05, foot)); var ragged = array<f32, 8>(0.0, 0.0, 0.7, 0.6, 0.45, 0.3, 0.2, 0.1);
    for (var i = 0u; i < 8u; i++) {
      let fit = 1.0 - sm(0.45, 1.1, size / max(depth, 0.25)); let fade = clamp((size / foot - 2.2) / 2.6, 0.0, 1.0); let a = fit * pow(size / 3.4, 0.55); tot += a * a; lost += a * a * (1.0 - fade * fade);
      if (fade * fit > 0.0) {
        let s = billow(sky.puff[i].xyz + vec3f(0.8 * rises.x + 0.6 * rises.y, 0.8 * rises.y - 0.6 * rises.x, rises.z) * sky.puff[i].w);
        b0 += (s.x + 0.45 * s.y) * fade * ragged[i]; am += s.x * fade * a; lump += s.x * fade * fit * size * 0.95;
        if (i < 7u) { v += s.yzw * (fade * fit * size * select(0.30, select(0.22, 0.42, c[22] > 0.01), i < 3u)); }
      }
      size /= 2.05;
    }
    l.u = 1.0 - cdf(am / (0.165 * sqrt(tot))); l.wd = 0.07 + 0.6 * sqrt(lost / tot);
    if (hs > 0.05) { // the flat base stays flat: moves grow with height in the cloud
      let lift = sm(0.0, 0.35, (z - min(c[0], select(1e9, c[3], c[5] > 0.0))) / max(depth, 0.2)); let q = p + off_body(v) * (hs * (0.75 + 0.25 * lift)); let r = sky_read(q);
      if (r.tx < 1e8) { c = r.c; o.tx = r.tx; zz = z + ((height_of(q) - z) * 0.8 - 0.35 * lump * hs) * lift - 0.055 * hs * (1.0 - lift) * clamp(b0 * 2.4, -1.5, 1.5); }
    }
  }
  let h1 = c[1] - c[0]; let h2 = c[4] - c[3]; let eaten = l.u * sqrt(max(l.u, 0.0)); var lo = 0.0;
  if (c[2] > 0.0 && h1 > 0.01) { let rt = mix(0.22, 0.42, c[10]) * h1; let rb = select(0.12 * h1, min(0.12 * h1, 0.06), l.near); lo = fill_(l, c[2], layer(zz, c[0], c[1], rb, rt) * h1 / (h1 - 0.5 * (rb + rt)), c[10] * 1.3 * (1.0 - sm(0.04, 0.22, foot)), 30.0); }
  // a heap is carved from all sides: F is 0 on the smooth hull and 1 in the heart, and the billows eat inward from the hull
  if (l.near && c[15] > 0.01 && l.nw > 0.0) {
    let hz = zz - c[0]; var e = 0.0;
    if (hz > 0.0 && hz < h1) { let low = 1.0 - sm(0.0, clamp(0.30 * h1, 0.10, 0.45), hz); let g = c[15] * (1.0 - pow(hz / h1, 2.4)) - 0.13 * low; e = 34.0 * (0.25 + 0.75 * sm(0.0, 0.16, hz)) * sm(-l.wd * 0.55 - 0.10 * low, l.wd * 0.55 + 0.10 * low, g / 0.62 - eaten) * sm(0.0, 0.03, hz) * sm(0.0, 0.05, g); }
    lo = mix(lo, e, l.nw * sm(0.0, 0.015, c[15]));
  }
  var de = 0.0;
  if (c[5] > 0.0 && h2 > 0.0) { let rb = min(0.10 * h2, 0.25); let rt = min(0.14 * h2, 1.1); de = fill_(l, c[5], layer(zz, c[3], c[4], rb, rt) * h2 / (h2 - 0.5 * (rb + rt)), sm(0.36, 0.6, c[9]), 17.0); }
  if (l.near && c[22] > 0.0 && l.nw > 0.0) {
    let hz = zz - c[3]; var e = 0.0;
    if (hz > 0.0 && hz < h2) { let x = hz / h2; let g = c[22] * (1.0 - x * x * x * x * x) - 0.10 * (1.0 - sm(0.0, 0.8, hz)) - 0.12 * sm(0.10, 0.5, x) * (1.0 - sm(0.7, 1.0, x)); e = 30.0 * (0.25 + 0.75 * sm(0.0, 0.25, hz)) * sm(-l.wd * 0.55, l.wd * 0.55, g / 0.62 - eaten) * sm(0.0, 0.03, hz) * sm(0.0, 0.05, g); }
    de = mix(de, e, l.nw);
  }
  var mi = 0.0;
  if (c0[14] > 0.0 && z > c0[12] && z < c0[13]) {
    let x = (z - c0[12]) / (c0[13] - c0[12]); mi = c0[14] * 6.0 * x * (1.0 - x);
    if (c0[23] > 0.01) { mi *= mix(1.0, 1.45 * sm(0.02, 0.30, abs(fract(x * (c0[13] - c0[12]) / 0.30) - 0.5)) + 0.10, c0[23] * sm(0.35, 0.9, c0[13] - c0[12])); }
  }
  // thick ice bulges and overhangs: its columns are read a little to the side, differently at each height
  if (foot < 0.22 && c0[8] * (c0[7] - c0[6]) > 0.4 && z > c0[6] - 0.6 && z < c0[7] + 0.6) {
    let g = 1.0 - sm(0.09, 0.22, foot); let firm = sm(0.6, 2.2, c0[7] - c0[6]); let out = on_body(up); var v = vec3f(0.0); var size = 5.2;
    for (var i = 0u; i < 4u; i++) { let k = clamp((size / foot - 1.8) / 2.4, 0.0, 1.0); if (k > 0.0) { let s = billow(sky.ice[i].xyz + body * sky.ice[i].w); v += s.yzw * (k * size * 0.17) + out * (0.10 * s.x * k * size); } size /= 2.1; }
    let q = p + off_body(v) * (g * (0.25 + 0.75 * firm)); var r = sky_read(q);
    if (r.tx < 1e8) { let rise = (height_of(q) - z) * g; c0[6] = r.c[6] - rise; c0[7] = r.c[7] - rise; c0[8] = r.c[8]; for (var k = 16u; k < 22u; k++) { c0[k] = r.c[k]; } c0[23] = r.c[23]; }
  }
  let e_ = east_of(up); let n_ = cross(up, e_);
  if (c0[14] > 6.0 && c0[23] < 0.01 && z <= c0[12] && z > c0[12] - 1.1) { // threads of drops that fall from a thick middle deck
    let h = c0[12] - z; let q = on_body(vec3f(p.xy, p.z + sky.r) - (e_ * c0[20] + n_ * c0[21]) * (0.05 * h * h)) * (6371.0 / (sky.r + z)); var m = 0.0;
    if (5.2 > 2.0 * foot) { m += 0.9 * noise(q / 5.2, 97u); } if (1.5 > 2.0 * foot) { m += 0.7 * noise(q / 1.5, 98u); } if (0.5 > 2.0 * foot) { m += 0.5 * noise(q / 0.5, 99u); }
    mi += 0.05 * c0[14] * sm(0.25, 1.3, m) * exp(-1.9 * h);
  }
  var hi = 0.0;
  if (c0[8] > 0.0 && z > c0[6] && z < c0[7]) {
    let y = (z - c0[6]) / (c0[7] - c0[6]);
    if (foot < 0.6) { // a crystal now h below the top left its head earlier; at 1 m/s through a wind that changes with height it has drifted by shear h^2 / 2
      let h = c0[7] - z; var q = sky_read(p + (e_ * c0[20] + n_ * c0[21]) * (0.052 * h * h * (1.0 + z / sky.r))).c; let x = clamp((q[7] - z) / max(q[7] - q[6], 0.05), 0.0, 1.0);
      let head = sm(0.0, 0.10, x) * pow(1.0 - x, 0.8) * (1.0 + 1.3 * exp(-x * x / 0.0256)) / 0.70; let thick = sm(2.5, 7.0, max(q[8] * (q[7] - q[6]), c0[8] * (c0[7] - c0[6])));
      hi = mix(q[8] * head, c0[8] * mix(1.16 * sm(0.0, 0.10, y) * sm(0.0, 0.20, 1.0 - y), 6.0 * y * (1.0 - y), sm(0.10, 0.5, foot)), thick);
    } else { hi = c0[8] * 6.0 * y * (1.0 - y); }
  }
  let ice = sm(6.0, 10.0, z); o.drops = lo + mi + de * (1.0 - ice); o.ice = hi + de * ice; o.c = c;
  return o;
}
// Rain below a storm, 1/km: shafts that hang from the base, lean with the wind and thin out as drops dry on the way down.
fn rain_at(p: vec3f, foot: f32, c: Cloud) -> f32 {
  let much = c.c[11]; if (much < 0.2) { return 0.0; } let z = height_of(p); let b = max(c.c[3], 0.5); if (z > b + 0.25 || z < 0.0) { return 0.0; }
  // every drop falls through slower air: the curtain is read where it left the base
  let h = b - z; let up = up_at(p); let e = east_of(up); let u = on_body(vec3f(p.xy, p.z + sky.r) - (e * c.c[20] + cross(up, e) * c.c[21]) * (0.018 * h)); let q = u * (6371.0 / length(u)); var m = 0.0; var L = array<f32, 4>(3.1, 1.3, 0.55, 0.24); var A = array<f32, 4>(0.7, 0.65, 0.5, 0.35);
  for (var i = 0u; i < 4u; i++) { let v = (1.0 - sm(0.25, 0.7, foot / L[i])) * A[i]; if (v > 0.0) { m += v * noise(q / L[i], 95u + i); } }
  return 0.030 * (much - 0.2) * sm(0.2, 6.0, much) * exp(1.1 * m) * sm(-0.25, 0.9, z / b + 0.35 * min(much / 30.0, 1.5)) * (1.0 - sm(b - 0.05, b + 0.25, z));
}
