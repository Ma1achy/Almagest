const LAND_TABLE = 16384u;
const LAND_PROBES = 16u;
const LAND_FADE = 0.4;
const LAND_CELLS = 64.0;
const LAND_UNDER = 6u;

struct FaceSpot { face: u32, uv: vec2f, front: f32, u: vec3f, v: vec3f, w: vec3f, du: vec2f, near: bool }
fn face_spot(off: vec3f) -> FaceSpot {
  let p = lands.bodies[ground].under + off;
  let m = abs(p);
  var a = 2u;
  if (m.x >= m.y && m.x >= m.z) { a = 0u; } else if (m.y >= m.z) { a = 1u; }
  let b = (a + 1u) % 3u;
  let c = (a + 2u) % 3u;
  var u = vec3f(0.0); u[b] = 1.0;
  var v = vec3f(0.0); v[c] = 1.0;
  let way = select(1.0, -1.0, p[a] < 0.0);
  var w = vec3f(0.0); w[a] = way;
  let o = lands.bodies[ground].on[a];
  let du = (vec2f(off[b], off[c]) - o.xy * way * off[a]) / m[a];
  return FaceSpot(2u * a + select(0u, 1u, p[a] < 0.0), vec2f(p[b], p[c]) / m[a], m[a], u, v, w, du, o.w == way);
}
struct PageSpot { page: u32, node: vec2f, corner: vec2f, layer: i32, scale: f32, level: u32 }
fn find_page(name: u32, ij: vec2u) -> u32 {
  var h = (name * 0x9e3779b1u) ^ (ij.x * 0x85ebca6bu) ^ (ij.y * 0xc2b2ae35u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h ^= h >> 15u;
  for (var k = 0u; k < LAND_PROBES; k++) {
    let e = pages.table[(h + k) & lands.mask];
    if (e == 0u) { break; }
    if ((e >> 16u) != (h >> 16u)) { continue; }
    let slot = (e & 0xffffu) - 1u;
    if ((pages.heads[slot].name & 0xffffu) == name && pages.heads[slot].i == ij.x && pages.heads[slot].j == ij.y) { return slot; }
  }
  return 0xffffffffu;
}
fn page_spot(f: FaceSpot, wanted: u32) -> PageSpot {
  var level = min(wanted, lands.bodies[ground].levels);
  loop {
    let across = f32(1u << level);
    var ij = vec2i(0);
    var inside = vec2f(0.0);
    if (f.near) {
      let cell = lands.bodies[ground].cells[3u * level + (f.face >> 1u)];
      let g = bitcast<vec2f>(cell.zw) + f.du * (0.5 * across);
      let k = floor(g);
      ij = bitcast<vec2i>(cell.xy) + vec2i(k);
      inside = g - k;
    } else {
      let g = (f.uv + 1.0) * 0.5 * across;
      ij = vec2i(floor(g));
      inside = g - floor(g);
    }
    let kept = clamp(ij, vec2i(0), vec2i((1 << level) - 1));
    inside = clamp(inside + vec2f(ij - kept), vec2f(0.0), vec2f(1.0));
    let slot = find_page(ground | (f.face << 8u) | (level << 11u), vec2u(kept));
    if (level == 0u || slot != 0xffffffffu) {
      let s = min(slot, arrayLength(&pages.heads) - 1u);
      return PageSpot(s, inside * LAND_CELLS, vec2f(f32(s % 30u), f32(s / 30u % 30u)) * 68.0 + 1.5, i32(s / 900u), 32.0 * across, level);
    }
    level--;
  }
}
// The share of a page that shows over its coarser one: a page that comes late, or leaves, does so over a while.
fn page_shown(s: PageSpot) -> f32 {
  let since = pages.heads[s.page].since;
  let t = clamp((lands.now - abs(since)) / LAND_FADE, 0.0, 1.0);
  return select(select(t, 1.0 - t, since < 0.0), 1.0, s.level == 0u);
}
fn read_page(t: texture_2d_array<f32>, s: PageSpot, node: vec2f) -> vec4f {
  return textureSampleLevel(t, land_smooth, (s.corner + node) / 2040.0, s.layer, 0.0);
}
fn land_level(width: f32, front: f32) -> f32 { return clamp(log2(lands.bodies[ground].radius * front * sqrt(front) / (32.0 * max(width, 1e-9))), 0.0, f32(lands.bodies[ground].levels)); }
fn twice() -> u32 { return select(2u, 1u, lands.now < -1e30); }
fn land_h(off: vec3f, level: f32) -> f32 { return height_on(face_spot(off), level, PageSpot(), 0xffffffffu); }
fn height_on(f: FaceSpot, level: f32, known: PageSpot, at: u32) -> f32 {
  let l = u32(level);
  let t = level - f32(l);
  var both = vec2f(0.0);
  for (var q = 0u; q < twice(); q++) {
    if (q == 1u && t < 0.02) { return both.x; }
    var h = 0.0;
    var left = 1.0;
    var wanted = l + q;
    for (var k = 0u; k < LAND_UNDER; k++) {
      var s = known;
      if (wanted != at) { s = page_spot(f, wanted); }
      let part = left * select(page_shown(s), 1.0, k == LAND_UNDER - 1u);
      if (part > 0.0) { h += part * (pages.heads[s.page].mid + 1e-3 * read_page(land_height, s, s.node).x); }
      left -= part;
      if (left <= 0.0) { break; }
      wanted = s.level - 1u;
    }
    both[q] = h;
  }
  return mix(both.x, both.y, t);
}
