// Solid ground as height pages: 64 x 64 texels, one page for a column of octree cells in the sector of the cube where that axis leads
// (docs/objects/planet-surfaces.md, section 1). All positions are taken from the point N under the camera, in body axes, so a texel of a
// centimetre is as exact as one of ten kilometres.
struct Solid {
  n: vec4f,              // N; w: radius km
  star: vec4f,           // toward the star, body axes; w: its angular radius
  shell: vec4f,          // highest ground km, detail (texels a pixel), ladder of levels: finest, soil surge
  law: vec4f,            // soil 0/1, surge width, sea fills what lies below zero 0/1, request every n-th pixel
  whole: array<vec4i, 26>,  // a level's page number of N along each axis
  part: array<vec4f, 26>,   // and the rest
}
struct Slot { mid: f32, born: f32, hi: f32, texel: f32 }   // km; frame it arrived; km; km
const FADE = 15.0;           // frames a new page takes to come in over the coarser one
@group(1) @binding(0) var<uniform> S: Solid;
@group(1) @binding(1) var t_table: texture_2d_array<u32>;  // 128 x 128 pages a layer: slot + 1 in 13 bits, 19 of a tag
@group(1) @binding(2) var t_high: texture_2d_array<f32>;   // height over the page's middle, m; slope variance left out
@group(1) @binding(3) var t_look: texture_2d_array<f32>;   // square root of reflectance; roughness over 0.5
@group(1) @binding(4) var<storage, read> slots: array<Slot>;
const SIDE = 64.0; const TILE = 68.0; const ROW = 30u; const ATLAS = 2048.0;
struct Spot { at: vec2f, layer: u32, slot: u32, level: i32, ok: bool }
struct Want { face: u32, level: i32, page: vec2i, inside: vec2f }
fn high_b(q: vec3f) -> f32 { let R = S.n.w; let s = dot(q, q) + 2.0 * R * dot(S.n.xyz, q); return s / (sqrt(max(s + R * R, 1.0)) + R); }
/// Change of direction from N, without ever subtracting two nearly equal numbers.
fn turn(q: vec3f, z: f32) -> vec3f { return (q - S.n.xyz * z) / (S.n.w + z); }
fn want(D: vec3f, level: i32) -> Want {
  let d = S.n.xyz + D; let a = abs(d); var w: Want; w.level = level; var i = 0u; if (a.x >= a.y && a.x >= a.z) { i = 0u; } else if (a.y >= a.z) { i = 1u; } else { i = 2u; }
  w.face = 2u * i + select(1u, 0u, d[i] > 0.0); let b = (i + 1u) % 3u; let c = (i + 2u) % 3u; let k = exp2(f32(level) - 1.0); let x = vec2f(S.part[level][b] + D[b] * k, S.part[level][c] + D[c] * k); let f = floor(x); let n = i32(exp2(f32(level)));
  w.page = clamp(vec2i(S.whole[level][b], S.whole[level][c]) + vec2i(f), vec2i(0), vec2i(n - 1)); w.inside = x - f; return w;
}
fn tag(w: Want) -> u32 { return ((w.face * 0x9e3779b1u) ^ (u32(w.page.x >> 7u) * 0x85ebca6bu) ^ (u32(w.page.y >> 7u) * 0xc2b2ae35u)) >> 13u; }
fn table_layer(w: Want) -> i32 { return select(48 + w.level - 8, w.level * 6 + i32(w.face), w.level < 8); }
var<private> looks: u32;
/// The page for a place, or the nearest coarser one that is here.
fn find(D: vec3f, level: i32) -> Spot {
  var s: Spot; var l = clamp(level, 0, i32(S.shell.z));
  loop { let w = want(D, l); looks++; let e = textureLoad(t_table, w.page & vec2i(127), table_layer(w), 0).x; if (e != 0u && (e >> 13u) == tag(w)) { s.slot = (e & 8191u) - 1u; let n = s.slot % (ROW * ROW); s.layer = s.slot / (ROW * ROW); s.at = vec2f(vec2u(n % ROW, n / ROW)) * TILE + 1.5 + w.inside * SIDE; s.level = l; s.ok = true; return s; }
    if (l == 0) { break; } l--; }
  return s;
}
fn tall(s: Spot, off: vec2f) -> vec2f { if (!s.ok) { return vec2f(0.0); } looks++; let v = textureSampleLevel(t_high, s_lin, (s.at + off) / ATLAS, s.layer, 0.0).xy; return vec2f(slots[s.slot].mid + v.x * 0.001, v.y); }
/// What a ray meets: the ground, or the level sea over it.
fn lid(h: f32) -> f32 { return select(h, max(h, 0.0), S.law.z > 0.5); }
/// Share of a page that is in. A page that comes late must not appear at once.
fn come_in(s: Spot) -> f32 { return select(clamp((f32(P.frame.x) - slots[s.slot].born) / FADE, 0.0, 1.0), 1.0, s.level == 0); }
/// Height through a page and, while it is new, through every coarser one it comes in over: the one below may be new itself.
fn tall_in(D: vec3f, level: i32) -> f32 { var s = find(D, level); var h = 0.0; var left = 1.0; for (var i = 0; i < 6; i++) { let w = select(come_in(s), 1.0, i == 5); h += left * w * tall(s, vec2f(0.0)).x; left *= 1.0 - w; if (left < 0.004) { break; } s = find(D, s.level - 1); } return h / (1.0 - left); }
fn level_for(texel: f32) -> f32 { return clamp(log2(2.0 * S.n.w / (SIDE * max(texel, 1e-9))), 0.0, S.shell.z); }
fn ground_at(D: vec3f, texel: f32) -> f32 { return lid(tall(find(D, i32(round(level_for(texel)))), vec2f(0.0)).x); }
/// Blended between the two nearest levels: a change of level is a slow morph.
fn ground_fine(D: vec3f, texel: f32) -> f32 { let l = level_for(texel); let a = floor(l); let h = tall_in(D, i32(a)); if (l - a < 0.02) { return lid(h); } return lid(mix(h, tall_in(D, i32(a) + 1), l - a)); }
fn span_to(o: vec3f, d: vec3f, h: f32) -> vec2f { let R = S.n.w; let b = dot(S.n.xyz, d) * R + dot(o, d); let z = high_b(o); let c = (z - h) * (z + h + 2.0 * R); var q = b * b - c; if (z > 2000.0) { let m = length((S.n.xyz * R + o) - d * b); q = (R + h - m) * (R + h + m); } if (q <= 0.0) { return vec2f(1.0, -1.0); } let s = sqrt(q); if (b < 0.0) { return vec2f(c / (-b + s), -b + s); } return vec2f(-b - s, -c / (b + s)); }
