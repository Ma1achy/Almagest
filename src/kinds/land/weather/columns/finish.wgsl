struct Tile { from_: vec2u, wide: u32, first: u32, span: u32, pad0: u32, pad1: u32, pad2: u32 }
const RIM = 4u;
@group(0) @binding(1) var<uniform> tile: Tile;
@group(0) @binding(2) var<storage, read_write> cols: array<f32>;
struct Coverage { now: u32, was: u32 }
@group(0) @binding(3) var<storage, read_write> has: array<Coverage>;
@group(0) @binding(4) var<storage, read_write> words: array<u32>;
@group(0) @binding(5) var<storage, read_write> spans: array<f32>;
var<private> LAY: array<u32, 4> = array<u32, 4>(0u, 3u, 12u, 6u);
fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 { return lattice_weather(u32(x), u32(y), u32(z), s); }
fn on_page(g: vec2u) -> vec2i { return vec2i(g + tile.from_) - i32(RIM); }
fn within(p: vec2i, rim: i32) -> bool { return all(p >= vec2i(rim)) && all(p < vec2i(i32(P.size) - rim)); }
fn outside(g: vec3u) -> bool { return g.x >= tile.wide || g.y >= tile.wide; }
@compute @workgroup_size(8, 8) fn seen(@builtin(global_invocation_id) g: vec3u) {
  if (outside(g)) { return; } let o = g.y * tile.wide + g.x; var b = 0u;
  if (within(on_page(g.xy), 0)) { for (var i = 0u; i < 4u; i++) { if (cols[o * K + LAY[i] + 2u] > 0.0) { b |= 1u << i; } } }
  has[o].now = b;
}
@compute @workgroup_size(8, 8) fn keep(@builtin(global_invocation_id) g: vec3u) { if (outside(g)) { return; } let o = g.y * tile.wide + g.x; has[o].was = has[o].now; }
@compute @workgroup_size(8, 8) fn spread(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy < vec2u(1u)) || any(g.xy >= vec2u(tile.wide - 1u)) || !within(on_page(g.xy), 1)) { return; }
  let n = tile.wide; let o = g.y * n + g.x; let was = has[o].was; if (was == 15u) { return; }
  var near = array<u32, 8>(o - 1u, o + 1u, o - n, o + n, o - n - 1u, o - n + 1u, o + n - 1u, o + n + 1u); var now = has[o].now;
  for (var i = 0u; i < 4u; i++) {
    if ((was & (1u << i)) != 0u) { continue; } let l = LAY[i]; var b = 0.0; var t = 0.0; var m = 0.0;
    for (var q = 0u; q < 8u; q++) { let a = near[q]; if (((has[a].was) & (1u << i)) != 0u) { b += cols[a * K + l]; t += cols[a * K + l + 1u]; m += 1.0; } }
    if (m > 0.0) { cols[o * K + l] = b / m; cols[o * K + l + 1u] = t / m; now |= 1u << i; }
  }
  has[o].now = now;
}
const NONE = -1e9;
fn high_face(o: u32) -> f32 {
  let ti = cols[o + 8u] * (cols[o + 7u] - cols[o + 6u]); let td = cols[o + 5u] * (cols[o + 4u] - cols[o + 3u]); if (ti + td < 0.05) { return NONE; }
  let di = cols[o + 7u] - 0.3; if (td < 0.5) { return di; } if (ti < 0.05) { return cols[o + 4u]; } return mix(min(cols[o + 4u], di), di, sm(1.0, 6.0, ti));
}
fn low_face(o: u32) -> f32 { return select(cols[o], cols[o + 1u], cols[o + 2u] > 0.0); }
fn rise(a: f32, h: f32) -> f32 { return select(a - h, 0.0, a <= NONE || h <= NONE); }
// source: ground/quantize.rs, IEEE 754 binary16 halfway cases round away from zero, including subnormals.
fn half_pair(pair: vec2f) -> u32 {
  let magnitude = bitcast<vec2u>(abs(pair));
  let normal = ((magnitude + 4096u) >> vec2u(13u)) - 112u * 1024u;
  let subnormal = vec2u(floor(min(abs(pair), vec2f(1.0)) * 16777216.0 + 0.5));
  let value = select(normal, subnormal, magnitude < vec2u(113u << 23u));
  let sign = (bitcast<vec2u>(pair) >> vec2u(16u)) & vec2u(0x8000u);
  let code = select(sign | min(value, vec2u(0x7bffu)), vec2u(0u), (magnitude - 1u) >= vec2u(0x7f7fffffu));
  return code.x | (code.y << 16u);
}
fn byte(x: f32, lo: f32, hi: f32) -> u32 { return u32(floor(clamp((x - lo) / (hi - lo), 0.0, 1.0) * 255.0 + 0.5)); }
fn four(a: u32, b: u32, c: u32, d: u32) -> u32 { return a | (b << 8u) | (c << 16u) | (d << 24u); }
@compute @workgroup_size(8, 8) fn finish(@builtin(global_invocation_id) g0: vec3u) {
  let inner = tile.wide - 2u * RIM; let id = g0.xy + tile.from_; if (g0.x >= inner || g0.y >= inner || id.x >= P.size || id.y >= P.size) { return; }
  let g = g0.xy + RIM; let o = (g.y * tile.wide + g.x) * K; let n = tile.wide * K; var s = vec4f(0.0);
  if (within(vec2i(id), 1)) {
    let k = 1.0 / (2.0 * P.texel);
    if (cols[o + 2u] > 0.0) { let h = low_face(o); s.x = (rise(low_face(o + K), h) - rise(low_face(o - K), h)) * k; s.y = (rise(low_face(o + n), h) - rise(low_face(o - n), h)) * k; }
    let h = high_face(o); s.z = (rise(high_face(o + K), h) - rise(high_face(o - K), h)) * k; s.w = (rise(high_face(o + n), h) - rise(high_face(o - n), h)) * k;
  }
  let at = vec2i(id); var root: array<u32, 4>; var on = 0u;
  for (var i = 0u; i < 4u; i++) { let v = cols[o + LAY[i] + 2u]; if (v > 0.0) { root[i] = byte(sqrt(sqrt(v)) + (f32(hash(at.x, at.y, 3 + i32(LAY[i]), 77u) & 255u) / 255.0 - 0.5) * 0.0175, 0.0, 4.47); on |= 1u << i; } }
  let d1 = f32(hash(at.x, at.y, 1, 77u) & 255u) / 255.0 - 0.5; let d2 = f32(hash(at.x, at.y, 2, 77u) & 255u) / 255.0 - 0.5; let w = tile.first + (id.y * P.size + id.x) * 8u;
  words[w] = half_pair(vec2f(cols[o], cols[o + 1u])); words[w + 1u] = half_pair(vec2f(cols[o + 3u], cols[o + 4u]));
  words[w + 2u] = four(byte(cols[o + 12u] + d1 * 0.039, 1.0, 11.0), byte(cols[o + 13u] - cols[o + 12u], 0.0, 2.55), byte(cols[o + 7u] + d2 * 0.068, 3.0, 20.4), byte(cols[o + 7u] - cols[o + 6u], 0.0, 6.4));
  words[w + 3u] = four(root[0], root[1], root[2], root[3]);
  words[w + 4u] = four(byte(cols[o + 15u], 0.0, 1.0), byte(cols[o + 10u], 0.0, 1.0), byte(cols[o + 22u], 0.0, 1.0), byte(cols[o + 11u], 0.0, 75.0));
  words[w + 5u] = four(byte(s.x, -1.6, 1.6), byte(s.y, -1.6, 1.6), byte(s.z, -1.6, 1.6), byte(s.w, -1.6, 1.6));
  words[w + 6u] = half_pair(vec2f(cols[o + 20u], cols[o + 21u])); words[w + 7u] = (half_pair(vec2f(cols[o + 23u], 0.0)) & 0xffffu) | (on << 16u);
}
@compute @workgroup_size(4, 4) fn blocks(@builtin(global_invocation_id) b: vec3u) {
  let inner = tile.wide - 2u * RIM; if (b.x * 8u >= inner || b.y * 8u >= inner) { return; } let start = tile.from_ + b.xy * 8u; if (start.x >= P.size || start.y >= P.size) { return; }
  var lower = vec4f(1e9); var upper = vec4f(-1e9);
  for (var y = 0u; y < 8u; y++) { for (var x = 0u; x < 8u; x++) {
    if (start.x + x >= P.size || start.y + y >= P.size) { continue; }
    let w = tile.first + ((start.y + y) * P.size + start.x + x) * 8u;
    let first = vec3u(words[w], words[w + 1u], words[w + 2u]);
    // #place pageHeights
    let base = vec4f(kinds.x, kinds.z, low, iceBase);
    let roof = vec4f(kinds.y, kinds.w, middleRoof, top);
    let layers = (vec4u(words[w + 7u] >> 16u) & vec4u(1u, 2u, 4u, 8u));
    lower = select(lower, min(lower, base), layers != vec4u(0u));
    upper = select(upper, max(upper, roof), layers != vec4u(0u));
    if (unpack4x8unorm(words[w + 4u]).w * 75.0 > 0.5) { lower.y = 0.0; upper.y = max(upper.y, kinds.z); }
  } }
  let m = P.size / 8u + 1u; let to = tile.span + (start.y / 8u * m + start.x / 8u) * 8u;
  for (var i = 0u; i < 4u; i++) { spans[to + 2u * i] = lower[i]; spans[to + 2u * i + 1u] = upper[i]; }
}
