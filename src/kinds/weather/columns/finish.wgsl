// A tile of columns becomes part of a page: `Page::spread`, `slopes`, `pack` and the first level of `bound` of kinds/weather/core/src/clouds.rs. RIM texels lie round the tile for its
// neighbours' sake. Eight words a texel, as kinds/weather/march/field.wgsl reads them.
struct Page { c: vec3f, texel: f32, e: vec3f, r: f32, n: vec3f, size: u32, ga: vec4f, gai: vec4i, gb: vec4f, clock: vec4f, clock2: vec4f, sun: vec4f, top: f32, nz: u32, cell: f32, half: f32 };
struct Tile { from_: vec2u, wide: u32, first: u32, span: u32, pad0: u32, pad1: u32, pad2: u32 }     // first texel of the tile itself; its width with the rim; first word of the page; first number of its clear table
const K = 24u;
const RIM = 4u;
@group(0) @binding(0) var<uniform> P: Page;
@group(0) @binding(1) var<uniform> tile: Tile;
@group(0) @binding(2) var<storage, read_write> cols: array<f32>;       // of the tile with its rim
@group(0) @binding(3) var<storage, read_write> has: array<u32>;        // which layers a texel knows the heights of; in the upper half as it was before this round
@group(0) @binding(4) var<storage, read_write> words: array<u32>;       // 128 MB; the maps go on in the next two (kinds/weather/march/field.wgsl)
@group(0) @binding(6) var<storage, read_write> words_1: array<u32>;
@group(0) @binding(7) var<storage, read_write> words_2: array<u32>;
const EACH = 33554432u;
fn put_word(at: u32, v: u32) { let o = at % EACH; switch at / EACH { case 0u: { words[o] = v; } case 1u: { words_1[o] = v; } default: { words_2[o] = v; } } }
@group(0) @binding(5) var<storage, read_write> spans: array<f32>;
var<private> LAY: array<u32, 4> = array<u32, 4>(0u, 3u, 12u, 6u);
fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u); }
// Its place on the page; the old passes leave the page's outer ring alone.
fn on_page(g: vec2u) -> vec2i { return vec2i(g + tile.from_) - i32(RIM); }
fn within(p: vec2i, rim: i32) -> bool { return all(p >= vec2i(rim)) && all(p < vec2i(i32(P.size) - rim)); }
fn outside(g: vec3u) -> bool { return g.x >= tile.wide || g.y >= tile.wide; }
@compute @workgroup_size(8, 8) fn seen(@builtin(global_invocation_id) g: vec3u) {
  if (outside(g)) { return; } let o = g.y * tile.wide + g.x; var b = 0u;
  if (within(on_page(g.xy), 0)) { for (var i = 0u; i < 4u; i++) { if (cols[o * K + LAY[i] + 2u] > 0.0) { b |= 1u << i; } } }
  has[o] = b;
}
@compute @workgroup_size(8, 8) fn keep(@builtin(global_invocation_id) g: vec3u) { if (outside(g)) { return; } let o = g.y * tile.wide + g.x; has[o] = (has[o] & 0xffffu) | (has[o] << 16u); }
// Clear texels beside a cloud take over its heights, so that filtering between them thins the cloud instead of bending it to another level. Three rounds of `keep` and this.
@compute @workgroup_size(8, 8) fn spread(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy < vec2u(1u)) || any(g.xy >= vec2u(tile.wide - 1u)) || !within(on_page(g.xy), 1)) { return; }
  let n = tile.wide; let o = g.y * n + g.x; let was = has[o] >> 16u; if (was == 15u) { return; }
  var near = array<u32, 8>(o - 1u, o + 1u, o - n, o + n, o - n - 1u, o - n + 1u, o + n - 1u, o + n + 1u); var now = has[o];
  for (var i = 0u; i < 4u; i++) {
    if ((was & (1u << i)) != 0u) { continue; } let l = LAY[i]; var b = 0.0; var t = 0.0; var m = 0.0;
    for (var q = 0u; q < 8u; q++) { let a = near[q]; if (((has[a] >> 16u) & (1u << i)) != 0u) { b += cols[a * K + l]; t += cols[a * K + l + 1u]; m += 1.0; } }
    if (m > 0.0) { cols[o * K + l] = b / m; cols[o * K + l + 1u] = t / m; now |= 1u << i; }
  }
  has[o] = now;
}
// Height of the upper face: ice where it is thick enough to be the face, else deep cloud, else ice. NONE: there is none.
const NONE = -1e9;
fn high_face(o: u32) -> f32 {
  let ti = cols[o + 8u] * (cols[o + 7u] - cols[o + 6u]); let td = cols[o + 5u] * (cols[o + 4u] - cols[o + 3u]); if (ti + td < 0.05) { return NONE; }
  let di = cols[o + 7u] - 0.3; if (td < 0.5) { return di; } if (ti < 0.05) { return cols[o + 4u]; } return mix(min(cols[o + 4u], di), di, sm(1.0, 6.0, ti));
}
fn low_face(o: u32) -> f32 { return select(cols[o], cols[o + 1u], cols[o + 2u] > 0.0); }
fn rise(a: f32, h: f32) -> f32 { return select(a - h, 0.0, a <= NONE || h <= NONE); }
fn byte(x: f32, lo: f32, hi: f32) -> u32 { return u32(floor(clamp((x - lo) / (hi - lo), 0.0, 1.0) * 255.0 + 0.5)); }
fn four(a: u32, b: u32, c: u32, d: u32) -> u32 { return a | (b << 8u) | (c << 16u) | (d << 24u); }
@compute @workgroup_size(8, 8) fn finish(@builtin(global_invocation_id) g0: vec3u) {
  let inner = tile.wide - 2u * RIM; let id = g0.xy + tile.from_; if (g0.x >= inner || g0.y >= inner || id.x >= P.size || id.y >= P.size) { return; }
  let g = g0.xy + RIM; let o = (g.y * tile.wide + g.x) * K; let n = tile.wide * K; var s = vec4f(0.0);
  if (within(vec2i(id), 1)) { // tilt of the cloud tops, from the columns beside: a slab of cloud is lit by the angle between the star and its own face, not the level
    let k = 1.0 / (2.0 * P.texel);
    if (cols[o + 2u] > 0.0) { let h = low_face(o); s.x = (rise(low_face(o + K), h) - rise(low_face(o - K), h)) * k; s.y = (rise(low_face(o + n), h) - rise(low_face(o - n), h)) * k; }
    let h = high_face(o); s.z = (rise(high_face(o + K), h) - rise(high_face(o - K), h)) * k; s.w = (rise(high_face(o + n), h) - rise(high_face(o - n), h)) * k;
  }
  let at = vec2i(id); var root: array<u32, 4>; var on = 0u;
  for (var i = 0u; i < 4u; i++) { let v = cols[o + LAY[i] + 2u]; if (v > 0.0) { root[i] = byte(sqrt(sqrt(v)) + (f32(hash(at.x, at.y, 3 + i32(LAY[i]), 77u) & 255u) / 255.0 - 0.5) * 0.0175, 0.0, 4.47); on |= 1u << i; } }
  let d1 = f32(hash(at.x, at.y, 1, 77u) & 255u) / 255.0 - 0.5; let d2 = f32(hash(at.x, at.y, 2, 77u) & 255u) / 255.0 - 0.5; let w = tile.first + (id.y * P.size + id.x) * 8u;
  put_word(w, pack2x16float(vec2f(cols[o], cols[o + 1u]))); put_word(w + 1u, pack2x16float(vec2f(cols[o + 3u], cols[o + 4u])));
  put_word(w + 2u, four(byte(cols[o + 12u] + d1 * 0.039, 1.0, 11.0), byte(cols[o + 13u] - cols[o + 12u], 0.0, 2.55), byte(cols[o + 7u] + d2 * 0.068, 3.0, 20.4), byte(cols[o + 7u] - cols[o + 6u], 0.0, 6.4)));
  put_word(w + 3u, four(root[0], root[1], root[2], root[3]));
  put_word(w + 4u, four(byte(cols[o + 15u], 0.0, 1.0), byte(cols[o + 10u], 0.0, 1.0), byte(cols[o + 22u], 0.0, 1.0), byte(cols[o + 11u], 0.0, 75.0)));
  put_word(w + 5u, four(byte(s.x, -1.6, 1.6), byte(s.y, -1.6, 1.6), byte(s.z, -1.6, 1.6), byte(s.w, -1.6, 1.6)));
  put_word(w + 6u, pack2x16float(vec2f(cols[o + 20u], cols[o + 21u]))); put_word(w + 7u, (pack2x16float(vec2f(cols[o + 23u], 0.0)) & 0xffffu) | (on << 16u));
}
// Lowest base and highest top of each layer in a block of 8 texels; the tile's own width is a multiple of 8. From these the wider levels and the joining of neighbours follow.
@compute @workgroup_size(4, 4) fn blocks(@builtin(global_invocation_id) b: vec3u) {
  let inner = tile.wide - 2u * RIM; if (b.x * 8u >= inner || b.y * 8u >= inner) { return; } let first = tile.from_ + b.xy * 8u; if (first.x >= P.size || first.y >= P.size) { return; }
  var q = array<f32, 8>(1e9, -1e9, 1e9, -1e9, 1e9, -1e9, 1e9, -1e9);
  for (var y = 0u; y < 8u; y++) { for (var x = 0u; x < 8u; x++) {
    if (first.x + x >= P.size || first.y + y >= P.size) { continue; } let o = ((b.y * 8u + y + RIM) * tile.wide + b.x * 8u + x + RIM) * K;
    for (var i = 0u; i < 4u; i++) { let l = LAY[i]; if (cols[o + l + 2u] > 0.0) { q[2u * i] = min(q[2u * i], cols[o + l]); q[2u * i + 1u] = max(q[2u * i + 1u], cols[o + l + 1u]); } }
    if (cols[o + 11u] > 0.5) { q[2] = 0.0; q[3] = max(q[3], cols[o + 3u]); }
  } }
  let m = P.size / 8u + 1u; let to = tile.span + (first.y / 8u * m + first.x / 8u) * 8u; for (var i = 0u; i < 8u; i++) { spans[to + i] = q[i]; }
}
